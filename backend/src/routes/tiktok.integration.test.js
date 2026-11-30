import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

// TikTok маршруттарын нақты Postgres + нақты HTTP арқылы тексереді; Apify
// мен Gemini ауыстырылады (желіге шықпайды, ақша жұмсалмайды).
//   TEST_DATABASE_URL=postgresql://postgres@localhost:5433/juz40_test npx vitest run
const URL_ = process.env.TEST_DATABASE_URL || '';
const isLocal = /@(localhost|127\.0\.0\.1)(:|\/)/.test(URL_);

describe.skipIf(!isLocal)('TikTok жарысы — бөлім, синхрон, рейтинг, жюри, анализ', () => {
  let pool, server, base, media, admin, apify, gemini;
  const users = [];
  const realFetch = global.fetch;

  async function api(method, path, { token, body } = {}) {
    const res = await realFetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = URL_;
    const express = require('express');
    const jwt = require('jsonwebtoken');
    const JWT_SECRET = require('../config/jwtSecret');
    pool = require('../config/db');
    await require('../config/schema')();
    await pool.query('TRUNCATE tiktok_departments, tiktok_syncs, tiktok_analyses RESTART IDENTITY CASCADE');
    await pool.query("DELETE FROM app_settings WHERE key = 'apify_token'");

    const mk = async (role) => {
      const u = `tt_${role}_${Date.now()}`;
      const { rows } = await pool.query(
        `INSERT INTO users (username, password, full_name, role, subject) VALUES ($1,'x',$1,$2,'MEDIA') RETURNING id`, [u, role]
      );
      users.push(rows[0].id);
      return jwt.sign({ id: rows[0].id, username: u, role }, JWT_SECRET);
    };
    media = await mk('media');
    admin = await mk('admin');

    apify = require('../tiktok/apify');
    gemini = require('../custdev/gemini');

    const app = express();
    app.use(express.json());
    app.use('/api/tiktok', require('./tiktok'));
    app.use('/api/st-recordings', require('./stRecordings'));
    server = app.listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(async () => {
    server?.close();
    await pool.query('TRUNCATE tiktok_departments, tiktok_syncs, tiktok_analyses RESTART IDENTITY CASCADE');
    await pool.query("DELETE FROM app_settings WHERE key = 'apify_token'");
    if (users.length) await pool.query('DELETE FROM users WHERE id = ANY($1)', [users]);
    await pool.end();
  });

  it('admin-ге де, басқа бетке де жол жоқ', async () => {
    expect((await api('GET', '/api/tiktok/overview', { token: admin })).status).toBe(403);
    expect((await api('GET', '/api/st-recordings', { token: media })).status).toBe(403);
  });

  it('толық айналым', async () => {
    const fiz = await api('POST', '/api/tiktok/departments', { token: media, body: { name: 'Физика', username: '@juz40_fiz', teamTag: '#juz40_fizika' } });
    expect(fiz.status).toBe(201);
    expect(fiz.body).toMatchObject({ username: 'juz40_fiz', teamTag: 'juz40_fizika' });
    await api('POST', '/api/tiktok/departments', { token: media, body: { name: 'Математика', username: 'juz40_mat' } });
    const team = await api('POST', '/api/tiktok/departments', { token: media, body: { isTeamAccount: true, username: 'juz40_team' } });
    expect(team.status).toBe(201);
    expect((await api('POST', '/api/tiktok/departments', { token: media, body: { name: 'X', username: 'juz40_mat' } })).status).toBe(400);

    vi.spyOn(apify, 'startRun').mockResolvedValue({ runId: 'run1', datasetId: 'ds1', status: 'READY' });
    vi.spyOn(apify, 'startPinnedRun').mockResolvedValue({ runId: 'run2', datasetId: 'ds2', status: 'READY' });
    const getRun = vi.spyOn(apify, 'getRun').mockResolvedValue({ status: 'RUNNING', datasetId: 'ds1' });
    const item = (id, user, iso, views, extra = {}) => ({
      id, authorMeta: { name: user }, createTimeISO: iso, playCount: views, diggCount: 10, commentCount: 1, shareCount: 1,
      videoMeta: { duration: 20 }, musicMeta: { musicOriginal: false }, text: 'видео', hashtags: [], ...extra,
    });
    // Бекітілген видеолар run-ы: осы айдағысы қалады, ескісі мен қайталанғаны түседі
    const pinnedItems = [
      item('7', 'juz40_mat', '2026-09-10T06:00:00Z', 800, { isPinned: true }),
      item('8', 'juz40_mat', '2024-08-25T06:00:00Z', 170000, { isPinned: true }),
      item('1', 'juz40_fiz', '2026-09-01T06:00:00Z', 1200, { isPinned: true }),
    ];
    vi.spyOn(apify, 'fetchItems').mockImplementation(async (ds) => (ds === 'ds2' ? pinnedItems : mainItems));
    const mainItems = ([
      item('1', 'juz40_fiz', '2026-09-01T06:00:00Z', 1200, { hashtags: [{ name: 'juz40_life' }], text: 'бірге @juz40_mat', authorMeta: { name: 'juz40_fiz', avatar: 'https://p16.tiktokcdn.com/fiz.jpeg' } }),
      item('2', 'juz40_fiz', '2026-09-02T06:00:00Z', 600, { videoMeta: { duration: 20, coverUrl: 'https://p16.tiktokcdn.com/c2.jpeg' } }),
      item('2', 'juz40_fiz', '2026-09-02T06:00:00Z', 600), // қайталанған
      item('3', 'juz40_mat', '2026-09-03T06:00:00Z', 300),
      item('4', 'juz40_team', '2026-09-04T06:00:00Z', 5000, { hashtags: [{ name: 'juz40_fizika' }] }),
      item('5', 'juz40_mat', '2026-08-31T06:00:00Z', 9999), // басқа ай
      item('6', 'stranger', '2026-09-05T06:00:00Z', 9999),  // тізімде жоқ
    ]);

    const sync = await api('POST', '/api/tiktok/sync', { token: media, body: { month: '2026-09' } });
    expect(sync.status).toBe(201);
    const [users_, from, to] = apify.startRun.mock.calls[0];
    expect([...users_].sort()).toEqual(['juz40_fiz', 'juz40_mat', 'juz40_team']);
    expect([from, to]).toEqual(['2026-09-01', '2026-09-30']);

    // Қатар басу — жаңа run іске қосылмайды
    const again = await api('POST', '/api/tiktok/sync', { token: media, body: { month: '2026-09' } });
    expect(again.body.id).toBe(sync.body.id);
    expect(apify.startRun).toHaveBeenCalledTimes(1);

    expect((await api('GET', `/api/tiktok/sync/${sync.body.id}`, { token: media })).body.status).toBe('running');
    getRun.mockImplementation(async (id) => ({ status: 'SUCCEEDED', datasetId: id === 'run2' ? 'ds2' : 'ds1' }));
    const coverDl = vi.spyOn(apify, 'downloadImage').mockResolvedValue({ type: 'image/jpeg', data: Buffer.from([0xff, 0xd8, 0xff, 0x02]) });
    const avatarDl = vi.spyOn(apify, 'downloadAvatar').mockResolvedValue({ type: 'image/jpeg', data: Buffer.from([0xff, 0xd8, 0xff, 0x01]) });
    const done = await api('GET', `/api/tiktok/sync/${sync.body.id}`, { token: media });
    expect(done.body).toMatchObject({ status: 'done', videoCount: 5 });
    expect(avatarDl).toHaveBeenCalledWith('https://p16.tiktokcdn.com/fiz.jpeg');

    // Ава — авторизациясыз ашылады, басқа сайттан <img> арқылы да
    const depts = (await api('GET', '/api/tiktok/departments', { token: media })).body;
    const fizDept = depts.find((d) => d.username === 'juz40_fiz');
    expect(fizDept.avatarVersion).toEqual(expect.any(Number));
    expect(depts.find((d) => d.username === 'juz40_mat').avatarVersion).toBeNull();
    const img = await realFetch(`${base}/api/tiktok/avatars/${fizDept.id}`);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/jpeg');
    expect(img.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect((await realFetch(`${base}/api/tiktok/avatars/999999`)).status).toBe(404);

    // Мұқаба: соңғы видеолардікі сақталады, авторизациясыз ашылады
    expect(coverDl).toHaveBeenCalledWith('https://p16.tiktokcdn.com/c2.jpeg');
    const cov = await realFetch(`${base}/api/tiktok/covers/2`);
    expect(cov.status).toBe(200);
    expect(cov.headers.get('content-type')).toBe('image/jpeg');
    expect((await realFetch(`${base}/api/tiktok/covers/nope`)).status).toBe(404);

    // Бөлісу сілтемесі: токен тек media-ға, есеп логинсіз, ұпайсыз
    expect((await realFetch(`${base}/api/tiktok/share`)).status).toBe(401);
    const { token: t1 } = (await api('GET', '/api/tiktok/share', { token: media })).body;
    expect(t1).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    expect((await api('GET', '/api/tiktok/share', { token: media })).body.token).toBe(t1);
    expect((await realFetch(`${base}/api/tiktok/public/report/wrong-token`)).status).toBe(404);
    vi.useFakeTimers({ now: new Date('2026-09-20T10:00:00Z'), toFake: ['Date'] });
    const rep = await realFetch(`${base}/api/tiktok/public/report/${t1}?month=2026-09`);
    vi.useRealTimers();
    expect(rep.status).toBe(200);
    const report = await rep.json();
    expect(report.month).toBe('2026-09');
    expect(report.totals.videos).toBeGreaterThan(0);
    const fizRep = report.departments.find((d) => d.username === 'juz40_fiz');
    expect(fizRep).toMatchObject({ videoCount: 2, postedWorkdays: 2 });
    expect(fizRep.videos[0]).toHaveProperty('url');
    // Ай әлі жүріп жатыр (сынақ уақыты — 2026-09) → бағалар жабық
    const raw = JSON.stringify(report);
    expect(report.finished).toBe(false);
    for (const secret of ['jury', 'total"', 'override', 'creativity', 'place', 'result']) expect(raw).not.toContain(secret);
    // Біткен ай → қорытынды рейтинг ашық (бірақ критерийлер бөлек емес)
    vi.useFakeTimers({ now: new Date('2026-10-05T10:00:00Z'), toFake: ['Date'] });
    const closed = await (await realFetch(`${base}/api/tiktok/public/report/${t1}?month=2026-09`)).json();
    vi.useRealTimers();
    expect(closed.finished).toBe(true);
    expect(closed.departments[0].result).toMatchObject({ place: 1, total: expect.any(Number), jury: expect.any(Number) });
    expect(JSON.stringify(closed)).not.toContain('creativity');
    const { token: t2 } = (await api('POST', '/api/tiktok/share/rotate', { token: media })).body;
    expect(t2).not.toBe(t1);
    expect((await realFetch(`${base}/api/tiktok/public/report/${t1}`)).status).toBe(404);
    expect((await realFetch(`${base}/api/tiktok/public/report/${t2}`)).status).toBe(200);

    // Мұқаба толтыру фонда Apify-ды шақырады — сынақта сыртқа шықпасын
    const pageCover = vi.spyOn(apify, 'coverFromPage').mockResolvedValue(null);
    const backfill = vi.spyOn(apify, 'startPostsRun').mockRejectedValue(new Error('offline'));
    // Кіру беті: топ-3 видео авторизациясыз, тек ашық өрістер
    vi.useFakeTimers({ now: new Date('2026-09-20T10:00:00Z'), toFake: ['Date'] });
    const top = await realFetch(`${base}/api/tiktok/public/top-videos`);
    vi.useRealTimers();
    expect(top.status).toBe(200);
    const list = await top.json();
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(3);
    expect(list[0]).toEqual({ id: expect.any(String), department: expect.any(String), views: expect.any(Number), url: expect.any(String), hasCover: expect.any(Boolean) });
    expect(list.map((x) => x.department)).not.toContain('Juz40_team');
    expect(list.map((x) => x.views)).toEqual([...list.map((x) => x.views)].sort((a, b) => b - a));
    vi.useFakeTimers({ now: new Date('2026-09-20T10:00:00Z'), toFake: ['Date'] });
    const more = await (await realFetch(`${base}/api/tiktok/public/top-videos?limit=99`)).json();
    const one = await (await realFetch(`${base}/api/tiktok/public/top-videos?limit=1`)).json();
    vi.useRealTimers();
    expect(more.length).toBeGreaterThanOrEqual(list.length);
    expect(more.length).toBeLessThanOrEqual(16);
    expect(one).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 50));
    expect(pageCover).toHaveBeenCalled(); // алдымен TikTok бетінен
    expect(backfill).toHaveBeenCalledTimes(1); // беттен шықпағанын Apify-дан; 10 минуттық үзіліс — қайта шақырмайды
    // TikTok парақшалары — логинсіз, тек ашық өрістер
    const pub = await (await realFetch(`${base}/api/tiktok/public/departments`)).json();
    expect(pub.find((d) => d.username === 'juz40_fiz')).toMatchObject({ name: 'Физика', url: 'https://www.tiktok.com/@juz40_fiz' });
    expect(Object.keys(pub[0]).sort()).toEqual(['avatarVersion', 'id', 'name', 'url', 'username']);
    const status = await (await realFetch(`${base}/api/tiktok/public/covers-status`)).json();
    expect(status.lastBackfill).toMatchObject({ tried: expect.any(Number), viaPage: 0 });
    // Видеосы бар әр бөлім пленкада бар
    expect(new Set(more.map((x) => x.department))).toEqual(new Set(['Физика', 'Математика']));

    const score = await api('PUT', '/api/tiktok/scores/2026-09/2', { token: media, body: { creativity: 8, ethics: 10, bonus: '', stabilityOverride: 7.5 } });
    expect(score.status).toBe(200);
    expect((await api('PUT', '/api/tiktok/scores/2026-09/2', { token: media, body: { statisticsOverride: 12 } })).status).toBe(400);
    expect((await api('PUT', '/api/tiktok/scores/2026-09/2', { token: media, body: { creativity: 11 } })).status).toBe(400);

    const ov = await api('GET', '/api/tiktok/overview?month=2026-09', { token: media });
    expect(ov.status).toBe(200);
    expect(ov.body.videos).toHaveLength(5);
    expect(ov.body.videos.find((x) => x.id === '2').hasCover).toBe(true);
    expect(ov.body.leaderboard[0]).toHaveProperty('streak');
    expect(ov.body.leaderboard[0]).toHaveProperty('badges');
    expect(ov.body.leaderboard).toHaveLength(2);
    const fizRow = ov.body.leaderboard.find((r) => r.name === 'Физика');
    expect(fizRow).toMatchObject({ videoCount: 2, postedWorkdays: 2, crossCount: 1, teamCount: 1 });
    const matRow = ov.body.leaderboard.find((r) => r.name === 'Математика');
    expect(matRow.jury).toMatchObject({ creativity: 8, ethics: 10, bonus: null });
    expect(matRow.override).toEqual({ stability: 7.5, statistics: null });
    expect(matRow.scores.stability).toBe(7.5);
    expect(matRow.scores.statistics).toBe(matRow.auto.statistics);
    expect(ov.body.lastSync.status).toBe('done');
    expect(ov.body.videos.find((v) => v.id === '4').isTeam).toBe(true);

    // Анализ — 5 видеодан аз
    expect((await api('POST', '/api/tiktok/analysis', { token: media, body: { month: '2026-09' } })).status).toBe(400);
    for (let i = 10; i < 14; i += 1) {
      await pool.query(
        `INSERT INTO tiktok_videos (id, department_id, username, posted_at, post_day, views) VALUES ($1, 1, 'juz40_fiz', '2026-09-08T06:00:00Z', '2026-09-08', 100)`,
        [String(i)]
      );
    }
    vi.spyOn(gemini, 'callGemini').mockResolvedValue('{"summary":"Қыркүйек жақсы","works":["a"],"weak":[],"departments":[],"ideas":["b"]}');
    process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'test';
    const an = await api('POST', '/api/tiktok/analysis', { token: media, body: { month: '2026-09' } });
    expect(an.status, JSON.stringify(an.body)).toBe(200);
    expect(an.body.summary).toBe('Қыркүйек жақсы');
    expect((await api('GET', '/api/tiktok/overview?month=2026-09', { token: media })).body.analysis.summary).toBe('Қыркүйек жақсы');
  });
  it('Apify токенін сайттан ауыстыру', async () => {
    const prevEnv = process.env.APIFY_TOKEN;
    delete process.env.APIFY_TOKEN;
    const info = vi.spyOn(apify, 'accountInfo');
    try {
      expect((await api('GET', '/api/tiktok/apify', { token: admin })).status).toBe(403);
      let st = await api('GET', '/api/tiktok/apify', { token: media });
      expect(st.body).toMatchObject({ configured: false, source: null, masked: null });

      expect((await api('PUT', '/api/tiktok/apify', { token: media, body: { token: 'қысқа' } })).status).toBe(400);

      // Apify «жарамсыз» десе — сақталмайды
      info.mockRejectedValueOnce(new apify.ApifyError('Apify токені жарамсыз немесе өшірілген', 'bad_token'));
      expect((await api('PUT', '/api/tiktok/apify', { token: media, body: { token: 'apify_api_BADBADBADBADBADBAD1234' } })).status).toBe(400);
      expect((await api('GET', '/api/tiktok/apify', { token: media })).body.configured).toBe(false);

      info.mockResolvedValue({ username: 'media2', plan: 'FREE', usedUsd: 1.2, limitUsd: 5, cycleEnd: null });
      const ok = await api('PUT', '/api/tiktok/apify', { token: media, body: { token: '  apify_api_GOODGOODGOODGOOD9876  ' } });
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({ configured: true, source: 'site', masked: '••••••9876', account: { username: 'media2', usedUsd: 1.2 } });
      expect(JSON.stringify(ok.body)).not.toContain('GOODGOOD');
      expect(info.mock.calls[info.mock.calls.length - 2][0]).toEqual({ tokenOverride: 'apify_api_GOODGOODGOODGOOD9876' });

      // Синхрон енді сайттағы токенді қолданады
      const realFetch2 = global.fetch;
      const seen = [];
      global.fetch = async (url, opts) => {
        if (String(url).startsWith('https://api.apify.com')) {
          seen.push(opts.headers.Authorization);
          return new Response(JSON.stringify({ data: { id: 'r', defaultDatasetId: 'd', status: 'READY' } }), { status: 201 });
        }
        return realFetch2(url, opts);
      };
      vi.mocked(apify.startRun).mockRestore?.();
      vi.mocked(apify.startPinnedRun).mockRestore?.();
      try {
        await apify.startRun(['juz40_fiz'], '2026-09-01', '2026-09-30');
      } finally {
        global.fetch = realFetch2;
      }
      expect(seen[0]).toBe('Bearer apify_api_GOODGOODGOODGOOD9876');

      const del = await api('DELETE', '/api/tiktok/apify', { token: media });
      expect(del.body).toMatchObject({ configured: false, source: null });
    } finally {
      info.mockRestore();
      if (prevEnv !== undefined) process.env.APIFY_TOKEN = prevEnv;
    }
  });
});
