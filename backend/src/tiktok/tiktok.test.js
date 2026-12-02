import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

const S = require('./scoring');
const { normalizeItem, incompleteProfiles, MAX_PER_PROFILE, buildInput, buildPinnedInput, accountInfo, setTokenSource, startRun, ApifyError } = require('./apify');
const apify = require('./apify');
const { computeInsights, parseAnalysis, generateAnalysis, buildAnalysisPrompt } = require('./insights');
const { mediaMayAccess } = require('../middleware/auth');
const { _internal: { cleanUsername, validateDept } } = require('../routes/tiktok');

describe('ай мен жұмыс күндері', () => {
  it('ай шекарасы, кібісе ақпан', () => {
    expect(S.monthRange('2026-10')).toEqual({ start: '2026-10-01', end: '2026-10-31' });
    expect(S.monthRange('2028-02').end).toBe('2028-02-29');
    expect(() => S.monthRange('2026-13')).toThrow();
  });

  it('тек дүйсенбі–жұма', () => {
    const w = S.workdays('2026-10-01', '2026-10-31');
    expect(w).toHaveLength(22);
    expect(w).not.toContain('2026-10-03'); // сенбі
    expect(w).toContain('2026-10-05'); // дүйсенбі
  });

  it('ағымдағы айда бағалау бүгінге дейін жүреді', () => {
    const win = S.scoringWindow('2026-10', new Date('2026-10-06T08:00:00Z'));
    expect(win.effectiveEnd).toBe('2026-10-06');
    // 3 қазан — сенбі (саналады), 4 қазан — жексенбі (саналмайды)
    expect(win.workdays).toEqual(['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-05', '2026-10-06']);
    expect(win.isCurrent).toBe(true);
    expect(S.scoringWindow('2026-09', new Date('2026-10-06T08:00:00Z')).workdays).toHaveLength(26);
    expect(S.countedDays('2026-11-01', '2026-11-30')).toHaveLength(25);
  });

  it('Алматы уақытымен күн: UTC 20:00 — келесі күн', () => {
    expect(S.almatyDay('2026-10-05T20:30:00Z')).toBe('2026-10-06');
    expect(S.almatyHour('2026-10-05T20:30:00Z')).toBe(1);
  });
});

describe('ұпайлар', () => {
  it('статистика шкаласы', () => {
    expect(S.statScore(0)).toBe(0);
    expect(S.statScore(250)).toBe(2.5);
    expect(S.statScore(500)).toBe(5);
    expect(S.statScore(750)).toBe(7.5);
    expect(S.statScore(5000)).toBe(10);
  });

  it('Juz40_team ұсынысы', () => {
    expect(S.teamAccountSuggestion([])).toBe(0);
    expect(S.teamAccountSuggestion(Array(5).fill({ views: 100 }))).toBe(3.5);
    expect(S.teamAccountSuggestion(Array(10).fill({ views: 1000 }))).toBe(10);
    expect(S.teamAccountSuggestion(Array(10).fill({ views: 500 }))).toBe(8.5);
  });

  it('@белгілерді сипаттамадан да алады', () => {
    expect(S.mentionsOf({ caption: 'бірге түстік @Juz40_Math. мен @juz40_bio', mentions: ['@x_y'] }).sort())
      .toEqual(['juz40_bio', 'juz40_math', 'x_y']);
  });

  const window = S.scoringWindow('2026-09', new Date('2026-10-06T08:00:00Z'));
  const departments = [
    { id: 1, name: 'Физика', username: 'juz40_fiz', teamTag: 'juz40_fizika' },
    { id: 2, name: 'Математика', username: 'juz40_mat', teamTag: null },
  ];
  const v = (o) => ({ isTeam: false, views: 0, likes: 0, comments: 0, shares: 0, hashtags: [], mentions: [], caption: '', ...o });
  const videos = [
    v({ departmentId: 1, postDay: '2026-09-01', views: 1200, likes: 100, hashtags: ['juz40_life'], caption: 'бірге @juz40_mat' }),
    v({ departmentId: 1, postDay: '2026-09-01', views: 800, hashtags: ['juz40_life'] }),
    v({ departmentId: 1, postDay: '2026-09-05', views: 20000 }), // сенбі — тұрақтылыққа кіреді
    v({ departmentId: 2, postDay: '2026-09-06', views: 300 }), // жексенбі — күн болып саналмайды
    v({ departmentId: 2, postDay: '2026-09-02', views: 300 }),
    v({ departmentId: 3, isTeam: true, postDay: '2026-09-03', views: 900, hashtags: ['juz40_fizika'] }),
  ];

  it('рейтинг: автомат ұпай, ұсыныстар, жюри, орын', () => {
    const rows = S.buildLeaderboard({ departments, videos, window, jury: { 2: { creativity: 9, ethics: 10 } } });
    const fiz = rows.find((r) => r.departmentId === 1);
    const mat = rows.find((r) => r.departmentId === 2);

    expect(fiz.videoCount).toBe(3);
    expect(fiz.postedWorkdays).toBe(2); // 1 қыркүйек + 5 қыркүйек (сенбі)
    expect(fiz.totalWorkdays).toBe(26);
    expect(mat.postedWorkdays).toBe(1);
    expect(fiz.auto.stability).toBe(0.8);
    expect(fiz.auto.statistics).toBe(10);
    expect(fiz.viralCount).toBe(1);
    expect(fiz.crossCount).toBe(1);
    expect(fiz.teamCount).toBe(1);
    expect(fiz.suggestions).toEqual({ crossDept: 2, teamAccount: 0.7, bonus: 3 });
    expect(fiz.total).toBe(10.8);

    expect(mat.suggestions.teamAccount).toBeNull();
    expect(mat.total).toBe(Math.round((0.4 + 3 + 19) * 10) / 10);
    expect(rows.map((r) => r.place)).toEqual([1, 2]);
    expect(rows[0].departmentId).toBe(2);
  });

  it('тимлид түзеткен Тұрақтылық/Статистика рейтингке кіреді, auto өзгермейді', () => {
    const rows = S.buildLeaderboard({ departments, videos, window, overrides: { 1: { stability: 8, statistics: null } } });
    const fiz = rows.find((r) => r.departmentId === 1);
    expect(fiz.auto).toEqual({ stability: 0.8, statistics: 10 });
    expect(fiz.override).toEqual({ stability: 8, statistics: null });
    expect(fiz.scores).toEqual({ stability: 8, statistics: 10 });
    expect(fiz.total).toBe(18);
  });

  it('тең ұпайда орын бірдей', () => {
    const rows = S.buildLeaderboard({ departments, videos: [], window });
    expect(rows.map((r) => r.place)).toEqual([1, 1]);
  });
});

describe('рейтинг детальдары: қозғалыс, серия, бейдждер', () => {
  const depts = [
    { id: 1, name: 'А', username: 'a', teamTag: null },
    { id: 2, name: 'Б', username: 'b', teamTag: null },
    { id: 3, name: 'В', username: 'v', teamTag: null },
  ];
  const v = (o) => ({ isTeam: false, views: 600, likes: 0, comments: 0, shares: 0, hashtags: [], mentions: [], caption: '', ...o });
  // 2026-09: 1-сәрсенбі. «Бүгін» — 18-ші (жұма)
  const win = S.scoringWindow('2026-09', new Date('2026-09-18T10:00:00Z'));
  const videos = [
    // А — бірінші аптада бәрінен алда, кейін тоқтады
    ...['2026-09-01', '2026-09-02', '2026-09-03', '2026-09-04', '2026-09-07', '2026-09-08', '2026-09-09', '2026-09-10', '2026-09-11']
      .map((d, i) => v({ departmentId: 1, postDay: d, views: 2000, id: `a${i}` })),
    // Б — соңғы аптада күн сайын, бүгін де салды, бір видеосы 20K
    ...['2026-09-14', '2026-09-15', '2026-09-16', '2026-09-17', '2026-09-18']
      .map((d, i) => v({ departmentId: 2, postDay: d, views: i === 0 ? 20000 : 1500, id: `b${i}` })),
    // В — бүгін әлі салмаған, кеше мен алдыңғы күні салды
    v({ departmentId: 3, postDay: '2026-09-16', id: 'v1' }), v({ departmentId: 3, postDay: '2026-09-17', id: 'v2', mentions: ['a'] }),
  ];

  const rows = S.enrichLeaderboard(S.buildLeaderboard({ departments: depts, videos, window: win }), { departments: depts, videos, window: win });
  const get = (id) => rows.find((r) => r.departmentId === id);

  it('7 күн бұрынғы орын', () => {
    expect(get(1).prevPlace).toBe(1);
    // бір апта бұрын Б мен В 0 ұпаймен тең 2-орында еді; енді В 3-ке түсті
    expect(get(3).prevPlace).toBe(2);
    expect(get(3).place).toBe(3);
  });

  it('серия: бүгін салмаса кешегіден санайды', () => {
    expect(get(2).streak).toBe(5);
    expect(get(2).postedToday).toBe(true);
    expect(get(3).streak).toBe(2);
    expect(get(3).postedToday).toBe(false);
    expect(get(1).streak).toBe(0);
  });

  it('бейдждер', () => {
    expect(get(2).badges).toEqual(expect.arrayContaining(['hit', 'record']));
    expect(get(2).recordViews).toBe(20000);
    expect(get(3).badges).toContain('team');
    expect(get(1).badges).not.toContain('record');
  });

  it('айдың бірінші аптасында prevPlace жоқ', () => {
    const w = S.scoringWindow('2026-09', new Date('2026-09-03T10:00:00Z'));
    const r = S.enrichLeaderboard(S.buildLeaderboard({ departments: depts, videos: [], window: w }), { departments: depts, videos: [], window: w });
    expect(r.every((x) => x.prevPlace === null)).toBe(true);
  });
});

describe('Apify жолын келтіру', () => {
  it('өрістерді алады, кіші әріппен, Алматы күнімен', () => {
    const n = normalizeItem({
      id: '735', authorMeta: { name: 'Juz40_Fiz' }, createTimeISO: '2026-10-05T19:30:00.000Z',
      playCount: 1500, diggCount: 90, commentCount: 4, shareCount: 2,
      videoMeta: { duration: 23 }, musicMeta: { musicOriginal: true, musicName: 'original sound' },
      text: 'сабақтан кейін #Juz40_Life', hashtags: [{ name: 'Juz40_Life' }], mentions: ['@juz40_mat'],
      webVideoUrl: 'https://www.tiktok.com/@juz40_fiz/video/735',
    });
    expect(n).toMatchObject({
      id: '735', username: 'juz40_fiz', postDay: '2026-10-06', views: 1500, likes: 90,
      durationSec: 23, musicOriginal: true, hashtags: ['juz40_life'], mentions: ['juz40_mat'],
    });
  });

  it('жарамсыз жол → null', () => {
    expect(normalizeItem({ id: '1' })).toBeNull();
    expect(normalizeItem(null)).toBeNull();
    expect(normalizeItem({ id: '1', authorMeta: { name: 'a' }, createTimeISO: 'xx' })).toBeNull();
  });

  it('Apify сұранысы күн аралығымен', () => {
    expect(buildInput(['a'], '2026-10-01', '2026-10-06')).toMatchObject({
      profiles: ['a'], oldestPostDateUnified: '2026-09-30', newestPostDate: '2026-10-07', profileSorting: 'latest', excludePinnedPosts: true,
    });
    // Бекітілгендер бөлек: күн сүзгісі жоқ, бекітілгендер алынады
    const p = buildPinnedInput(['a']);
    expect(p).toMatchObject({ profiles: ['a'], excludePinnedPosts: false, profileSorting: 'latest' });
    expect(p.oldestPostDateUnified).toBeUndefined();
    expect(p.resultsPerPage).toBeLessThanOrEqual(5);
  });
});

describe('инсайттар және ИИ', () => {
  const vids = Array.from({ length: 12 }, (_, i) => ({
    id: String(i), departmentId: 1, isTeam: false, postDay: '2026-09-0' + ((i % 5) + 1),
    postedAt: '2026-09-01T13:00:00Z', views: i < 6 ? 2000 : 300, likes: 10, comments: 1, shares: 0,
    durationSec: i < 6 ? 12 : 45, musicOriginal: i % 2 === 0, hashtags: i < 3 ? ['juz40_life'] : [], mentions: [], caption: 'x',
  }));

  it('белгі бойынша топтайды, ең жақсысын табады', () => {
    const ins = computeInsights(vids);
    expect(ins.overall.count).toBe(12);
    const dur = ins.dimensions.find((d) => d.key === 'duration');
    expect(dur.buckets.map((b) => b.label)).toEqual(['15 сек-қа дейін', '30–60 сек']);
    expect(dur.best).toBe('15 сек-қа дейін');
    expect(ins.top[0].views).toBe(2000);
    expect(ins.bottom[0].views).toBe(300);
  });

  it('ИИ жауабын тазалайды', () => {
    const r = parseAnalysis('```json\n{"summary":"ok","works":["a",""],"weak":[],"departments":[{"name":"Физика","advice":["x"]},{"advice":[]}],"ideas":["i"]}\n```');
    expect(r).toEqual({ summary: 'ok', works: ['a'], weak: [], departments: [{ name: 'Физика', advice: ['x'] }], ideas: ['i'] });
    expect(() => parseAnalysis('жоқ')).toThrow();
  });

  it('Gemini-ге схемамен шақырады', async () => {
    const call = vi.fn().mockResolvedValue('{"summary":"Ай жақсы","works":[],"weak":[],"departments":[],"ideas":[]}');
    const input = {
      month: '2026-09',
      leaderboard: S.buildLeaderboard({ departments: [{ id: 1, name: 'Физика', username: 'f' }], videos: vids, window: S.scoringWindow('2026-09', new Date('2026-10-06')) }),
      insights: computeInsights(vids),
      departmentsById: { 1: { name: 'Физика' } },
    };
    const out = await generateAnalysis(input, { apiKey: 'k', call });
    expect(out.summary).toBe('Ай жақсы');
    expect(call.mock.calls[0][1].responseSchema.required).toContain('ideas');
    expect(buildAnalysisPrompt(input).userText).toContain('Физика');
  });

  it('кілтсіз — қате', async () => {
    await expect(generateAnalysis({}, { apiKey: '' })).rejects.toThrow('GEMINI_API_KEY');
  });
});

describe('media рөлі', () => {
  it('тек TikTok пен auth', () => {
    expect(mediaMayAccess('media', '/api/tiktok/overview?month=2026-10')).toBe(true);
    expect(mediaMayAccess('media', '/api/auth/me')).toBe(true);
    expect(mediaMayAccess('media', '/api/st-recordings')).toBe(false);
    expect(mediaMayAccess('media', '/api/tiktokx')).toBe(false);
    expect(mediaMayAccess('admin', '/api/st-recordings')).toBe(true);
  });

  it('username-ді сілтемеден де алады', () => {
    expect(cleanUsername('https://www.tiktok.com/@Juz40_Fiz?lang=ru')).toBe('juz40_fiz');
    expect(cleanUsername('@juz40.bio')).toBe('juz40.bio');
    expect(validateDept({ name: '', username: 'x y' }).errors).toHaveLength(2);
    expect(validateDept({ isTeamAccount: true, username: 'juz40_team' }).value.name).toBe('Juz40_team');
  });
});

describe('бастапқы бөлімдер тізімі', () => {
  const { DEFAULT_DEPARTMENTS, TEAM_ACCOUNT } = require('./defaultDepartments');
  it('барлық username валидациядан өтеді, қайталанбайды', () => {
    const all = [...DEFAULT_DEPARTMENTS, TEAM_ACCOUNT];
    all.forEach((d) => expect(validateDept({ ...d, isTeamAccount: d === TEAM_ACCOUNT }).errors).toEqual([]));
    expect(new Set(all.map((d) => d.username)).size).toBe(all.length);
    expect(DEFAULT_DEPARTMENTS).toHaveLength(13);
  });
});

describe('TikTok авасы', () => {
  const res = (type, bytes, ok = true) => ({ ok, headers: { get: () => type }, arrayBuffer: async () => new Uint8Array(bytes).buffer });

  it('normalizeItem ава сілтемесін алады', () => {
    const v = apify.normalizeItem({ id: '1', authorMeta: { name: 'A', avatar: 'https://x/a.jpg' }, createTimeISO: '2026-09-01T06:00:00Z' });
    expect(v.avatar).toBe('https://x/a.jpg');
  });

  it('тек https сурет, шектен үлкен емес', async () => {
    const ok = await apify.downloadAvatar('https://x/a.jpg', { fetchImpl: async () => res('image/jpeg; q=1', [1, 2, 3]) });
    expect(ok.type).toBe('image/jpeg');
    expect(ok.data.length).toBe(3);
    expect(await apify.downloadAvatar('http://x/a.jpg', { fetchImpl: async () => res('image/jpeg', [1]) })).toBeNull();
    expect(await apify.downloadAvatar('https://x/a', { fetchImpl: async () => res('text/html', [1]) })).toBeNull();
    expect(await apify.downloadAvatar('https://x/a', { fetchImpl: async () => res('image/png', [1], false) })).toBeNull();
    expect(await apify.downloadAvatar('https://x/a', { fetchImpl: async () => { throw new Error('net'); } })).toBeNull();
    // content-type дұрыс болмаса — байттардан анықтайды
    const jpeg = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1];
    const sniffed = await apify.downloadImage('https://x/c', { fetchImpl: async () => res('application/octet-stream', jpeg) });
    expect(sniffed.type).toBe('image/jpeg');
    expect(await apify.downloadImage('https://x/c', { fetchImpl: async () => res('application/octet-stream', [60, 104, 116, 109, 108, 62, 0, 0, 0, 0, 0, 0]) })).toBeNull();
    // CDN-ге referer мен user-agent жібереді
    let sent;
    await apify.downloadImage('https://x/d', { fetchImpl: async (u, o) => { sent = o.headers; return res('image/png', [1]); } });
    expect(sent.Referer).toBe('https://www.tiktok.com/');
  });

  it('TikTok бетінен мұқаба: алдымен шағын zoomCover 480', async () => {
    const html = (extra) => ({ ok: true, text: async () => `<script>{"cover":"https:\\u002F\\u002Fcdn.x\\u002Fbig.jpg",${extra}}</script>` });
    const small = await apify.coverFromPage('https://www.tiktok.com/@a/video/1', {
      fetchImpl: async () => html('"zoomCover":{"240":"https:\\u002F\\u002Fcdn.x\\u002F240.jpg","480":"https:\\u002F\\u002Fcdn.x\\u002F480.jpeg?a=1\\u0026b=2"}'),
    });
    expect(small).toBe('https://cdn.x/480.jpeg?a=1&b=2');
    const big = await apify.coverFromPage('https://www.tiktok.com/@a/video/1', { fetchImpl: async () => html('"x":1') });
    expect(big).toBe('https://cdn.x/big.jpg');
    expect(await apify.coverFromPage('https://evil.example/video/1', { fetchImpl: async () => html('') })).toBeNull();
    expect(await apify.coverFromPage('https://www.tiktok.com/@a/video/1', { fetchImpl: async () => ({ ok: false, status: 403 }) })).toBeNull();
  });
});

describe('Apify токені мен аккаунт', () => {
  const resp = (status, body) => ({ ok: status < 400, status, json: async () => body });
  // routes/tiktok жүктелгенде токен көзі базаға қосылады — бұл тесттерде базасыз
  beforeEach(() => setTokenSource(async () => null));
  afterEach(() => setTokenSource(async () => null));

  it('сайттағы токен Railway-дегіден бұрын тұрады', async () => {
    const prev = process.env.APIFY_TOKEN;
    process.env.APIFY_TOKEN = 'env_token_aaaaaaaaaaaaaaaa';
    const auths = [];
    const fetchImpl = async (url, o) => { auths.push(o.headers.Authorization); return resp(201, { data: { id: 'r', defaultDatasetId: 'd', status: 'READY' } }); };
    await startRun(['a'], '2026-10-01', '2026-10-02', { fetchImpl });
    setTokenSource(async () => 'site_token_bbbbbbbbbbbbbbbb');
    await startRun(['a'], '2026-10-01', '2026-10-02', { fetchImpl });
    expect(auths).toEqual(['Bearer env_token_aaaaaaaaaaaaaaaa', 'Bearer site_token_bbbbbbbbbbbbbbbb']);
    if (prev === undefined) delete process.env.APIFY_TOKEN; else process.env.APIFY_TOKEN = prev;
  });

  it('токен жоқ / жарамсыз', async () => {
    const prev = process.env.APIFY_TOKEN;
    delete process.env.APIFY_TOKEN;
    await expect(startRun(['a'], '2026-10-01', '2026-10-06', { fetchImpl: async () => resp(200, {}) })).rejects.toMatchObject({ code: 'no_token' });
    const bad = async () => resp(401, { error: { message: 'User was not found or authentication token is not valid' } });
    await expect(accountInfo({ fetchImpl: bad, tokenOverride: 't' })).rejects.toBeInstanceOf(ApifyError);
    await expect(accountInfo({ fetchImpl: bad, tokenOverride: 't' })).rejects.toMatchObject({ code: 'bad_token' });
    if (prev !== undefined) process.env.APIFY_TOKEN = prev;
  });

  it('аккаунт шығыны', async () => {
    const fetchImpl = async (url) => (url.endsWith('/limits')
      ? resp(200, { data: { current: { monthlyUsageUsd: 4.567 }, limits: { maxMonthlyUsageUsd: 5 }, monthlyUsageCycle: { endAt: '2026-11-06T00:00:00Z' } } })
      : resp(200, { data: { username: 'juz40media', plan: { id: 'FREE' } } }));
    expect(await accountInfo({ fetchImpl, tokenOverride: 't' })).toEqual({
      username: 'juz40media', plan: 'FREE', usedUsd: 4.57, limitUsd: 5, cycleEnd: '2026-11-06T00:00:00Z',
    });
  });
});

describe('incompleteProfiles — толық келмеген профильдер', () => {
  const v = (u) => ({ id: '1', authorMeta: { name: u } });
  it('қате берген, шекке тірелген және бос қалған профильді табады', () => {
    const items = [v('ok'), { errorCode: 'PROFILE_PRIVATE', input: 'https://www.tiktok.com/@Blocked' },
      { errorCode: 'FILTER_NO_PASS', input: 'quiet' }, ...Array.from({ length: MAX_PER_PROFILE }, () => v('big'))];
    expect(incompleteProfiles(items, ['ok', 'blocked', 'quiet', 'big', 'lost', 'fresh'], { lost: 5, ok: 1 }))
      .toEqual(['blocked', 'big', 'lost']);
  });
  it('бір айда 150-ден көп видеоға жетеді', () => expect(MAX_PER_PROFILE).toBeGreaterThanOrEqual(600));
});
