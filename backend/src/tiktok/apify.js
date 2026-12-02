// Apify (clockworks/tiktok-scraper) арқылы профильдердің видеоларын алу.
// Жұмыс екі қадамда: startRun іске қосады да run id береді, кейін
// getRun / fetchItems күйін тексереді. Ұзақ сұранысты ұстап тұрмаймыз —
// фронтенд күйін сұрап тұрады, сервер қайта қосылса да ештеңе жоғалмайды.

const { almatyDay } = require('./scoring');

const API = 'https://api.apify.com/v2';
const ACTOR = 'clockworks~tiktok-scraper';
// Бір профильге ең көп видео. 150 аз болды: айына 180+ видео шығаратын
// бөлімнің ай басындағы күндері келмей қалатын. Күн сүзгісі бәрібір тек
// осы айды алады, сондықтан бұл — тек сақтық шегі.
const MAX_PER_PROFILE = Math.max(600, Number(process.env.TIKTOK_MAX_PER_PROFILE) || 0);

// YYYY-MM-DD күніне n күн қосу
function shiftDay(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

class ApifyError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code; // 'no_token' | 'http' | 'limit'
  }
}

// Токен қайдан алынады: сайттағы баптаудан (базада) немесе Railway-дегі
// APIFY_TOKEN-нен. Маршрут іске қосылғанда setTokenSource арқылы базаны қосады.
let tokenSource = async () => null;
function setTokenSource(fn) { tokenSource = fn; }

async function token() {
  const fromSite = await tokenSource();
  const t = fromSite || process.env.APIFY_TOKEN;
  if (!t) throw new ApifyError('Apify токені қосылмаған — TikTok беті → Apify баптауына жаңа токен енгізіңіз', 'no_token');
  return t;
}

async function call(path, { method = 'GET', body, fetchImpl = fetch, tokenOverride } = {}) {
  const auth = tokenOverride || await token();
  const res = await fetchImpl(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status}`;
    if (res.status === 401) throw new ApifyError('Apify токені жарамсыз немесе өшірілген', 'bad_token');
    // Тегін лимит біткенде Apify 402/403 қайтарады
    const code = res.status === 402 || /limit|usage|exceed/i.test(msg) ? 'limit' : 'http';
    throw new ApifyError(`Apify: ${msg}`, code);
  }
  return data;
}

function buildInput(usernames, start, end) {
  return {
    profiles: usernames,
    profileScrapeSections: ['videos'],
    profileSorting: 'latest',
    resultsPerPage: MAX_PER_PROFILE,
    // Apify күнді UTC-пен есептейді, ал біз Алматымен (UTC+5): шеткі күндердің
    // видеосы түсіп қалмасын деп екі жақтан бір күн артық сұраймыз. Артығын
    // ingest Алматы күні бойынша өзі тастайды.
    oldestPostDateUnified: shiftDay(start, -1),
    newestPostDate: shiftDay(end, 1),
    // Бекітілген (pinned) ескі видеолар профильдің басында тұрады. Оларды
    // алып тастамасақ, скрейпер «ескі видео басталды» деп сол жерде тоқтайды
    // да, бөлімнің осы айдағы видеолары мүлде келмейді (PR, Маркетинг).
    // Бекітілгендердің өзін buildPinnedInput бөлек run-мен алады.
    excludePinnedPosts: true,
  };
}

// TikTok-та ең көбі 3 видео бекітіледі, олар профильдің ең басында тұрады.
// Күн сүзгісінсіз алғашқы бірнеше видеоны аламыз — бекітілген видео осы айға
// тиесілі болса, ingest оны күні бойынша өзі қалдырады, ескісін тастайды.
const PINNED_PER_PROFILE = 5;

function buildPinnedInput(usernames) {
  return {
    profiles: usernames,
    profileScrapeSections: ['videos'],
    profileSorting: 'latest',
    resultsPerPage: PINNED_PER_PROFILE,
    excludePinnedPosts: false,
  };
}

async function startRun(usernames, start, end, deps = {}) {
  const data = await call(`/acts/${ACTOR}/runs`, { method: 'POST', body: buildInput(usernames, start, end), ...deps });
  return { runId: data.data.id, datasetId: data.data.defaultDatasetId, status: data.data.status };
}

async function startPinnedRun(usernames, deps = {}) {
  const data = await call(`/acts/${ACTOR}/runs`, { method: 'POST', body: buildPinnedInput(usernames), ...deps });
  return { runId: data.data.id, datasetId: data.data.defaultDatasetId, status: data.data.status };
}

// Нақты видеолардың мәліметін (мұқабасын) алу — мұқабасы жоқ видеоларды толтыру үшін
async function startPostsRun(urls, deps = {}) {
  const data = await call(`/acts/${ACTOR}/runs?waitForFinish=60`, {
    method: 'POST', body: { postURLs: urls, resultsPerPage: 1, shouldDownloadVideos: false, shouldDownloadCovers: false }, ...deps,
  });
  return { runId: data.data.id, datasetId: data.data.defaultDatasetId, status: data.data.status };
}

async function getRun(runId, deps = {}) {
  const data = await call(`/actor-runs/${encodeURIComponent(runId)}`, deps);
  return { status: data.data.status, datasetId: data.data.defaultDatasetId };
}

async function fetchItems(datasetId, deps = {}) {
  return call(`/datasets/${encodeURIComponent(datasetId)}/items?clean=true&format=json`, deps);
}

// Аккаунт пен айлық шығын — сайдбардағы «қанша қалды» индикаторы үшін.
// Бір токенді сақтамас бұрын тексеру үшін де қолданылады (tokenOverride).
async function accountInfo(deps = {}) {
  const [me, limits] = await Promise.all([
    call('/users/me', deps),
    call('/users/me/limits', deps).catch(() => null),
  ]);
  const l = limits?.data || {};
  const used = Number(l.current?.monthlyUsageUsd);
  const max = Number(l.limits?.maxMonthlyUsageUsd);
  return {
    username: me?.data?.username || null,
    plan: me?.data?.plan?.id || null,
    usedUsd: Number.isFinite(used) ? Math.round(used * 100) / 100 : null,
    limitUsd: Number.isFinite(max) ? Math.round(max * 100) / 100 : null,
    cycleEnd: l.monthlyUsageCycle?.endAt || null,
  };
}

const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);

// Apify жолын біздің кестеге сай пішінге келтіреді. Жарамсыз жол → null.
function normalizeItem(it) {
  if (!it || typeof it !== 'object') return null;
  const username = String(it.authorMeta?.name || '').toLowerCase();
  const iso = it.createTimeISO || (it.createTime ? new Date(Number(it.createTime) * 1000).toISOString() : null);
  const id = String(it.id || '').trim();
  if (!username || !iso || !id || Number.isNaN(new Date(iso).getTime())) return null;
  return {
    id,
    username,
    postedAt: new Date(iso).toISOString(),
    postDay: almatyDay(iso),
    views: num(it.playCount),
    likes: num(it.diggCount),
    comments: num(it.commentCount),
    shares: num(it.shareCount),
    durationSec: num(it.videoMeta?.duration),
    musicOriginal: it.musicMeta ? Boolean(it.musicMeta.musicOriginal) : null,
    musicName: it.musicMeta?.musicName ? String(it.musicMeta.musicName).slice(0, 200) : null,
    caption: String(it.text || '').slice(0, 2200),
    hashtags: (it.hashtags || []).map((h) => String(h?.name || h || '').toLowerCase()).filter(Boolean),
    mentions: (it.mentions || []).map((m) => String(m).replace(/^@/, '').toLowerCase()).filter(Boolean),
    url: it.webVideoUrl || `https://www.tiktok.com/@${username}/video/${id}`,
    cover: it.videoMeta?.coverUrl || null,
    avatar: it.authorMeta?.avatar || it.authorMeta?.originalAvatarUrl || null,
  };
}

// Қай профиль толық келмегенін табу. Apify бір профильді аша алмаса да run
// «SUCCEEDED» болып бітеді, сондықтан бұрын бөлімнің видеосы үнсіз жоғалатын.
//   items — негізгі run-ның жолдары, usernames — сұралған профильдер,
//   stored — { username: осы айда базада бұрыннан бар видео саны }
const EMPTY_OK = new Set(['FILTER_NO_PASS', 'PROFILE_EMPTY']); // видеосы жоқ — қате емес
function incompleteProfiles(items, usernames, stored = {}) {
  const got = {};
  const bad = new Set();
  const nameOf = (it) => {
    const raw = String(it?.authorMeta?.name || it?.input || it?.profile || it?.url || '').toLowerCase();
    const m = raw.match(/tiktok\.com\/@([^/?#]+)/);
    return (m ? m[1] : raw).replace(/^@/, '');
  };
  items.forEach((it) => {
    if (it?.errorCode) { if (!EMPTY_OK.has(it.errorCode)) bad.add(nameOf(it)); return; }
    const u = nameOf(it);
    got[u] = (got[u] || 0) + 1;
  });
  return usernames.filter((u) => bad.has(u) || (got[u] || 0) >= MAX_PER_PROFILE || (!got[u] && stored[u] > 0));
}

// Профиль суретін жүктеу. TikTok CDN сілтемелерінің мерзімі бірнеше күнде
// бітеді және басқа сайттан тікелей ашуға жиі тыйым салынады, сондықтан
// суреттің өзін базаға сақтаймыз. Тек https және тек сурет, 1 МБ-тан аз.
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const IMAGE_TYPES = /^image\/(jpeg|png|webp|gif|avif|heic|heif)$/;
// TikTok CDN кейде content-type-ты дұрыс бермейді (application/octet-stream,
// binary/...) — сондай кезде файлдың алғашқы байттарынан анықтаймыз.
function sniffImage(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.slice(0, 4).toString('hex') === '89504e47') return 'image/png';
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf.slice(0, 4).toString() === 'GIF8') return 'image/gif';
  const brand = buf.slice(4, 12).toString();
  if (/^ftyp(heic|heix|mif1|avif)/.test(brand)) return brand.includes('avif') ? 'image/avif' : 'image/heic';
  return null;
}
// TikTok CDN referer/user-agent-сыз сұранысты кейде қайтарады (403)
const CDN_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
  Referer: 'https://www.tiktok.com/',
  Accept: 'image/avif,image/webp,image/jpeg,image/png,image/*;q=0.8',
};
async function downloadImage(url, { fetchImpl = fetch, timeoutMs = 10000, tries = 2 } = {}) {
  if (!/^https:\/\//i.test(String(url || ''))) return null;
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { signal: ctrl.signal, headers: CDN_HEADERS });
      if (!res.ok) {
        lastImageError = `HTTP ${res.status}`;
        if (res.status >= 500 && attempt < tries) continue;
        return null;
      }
      const header = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length || buf.length > AVATAR_MAX_BYTES) { lastImageError = `size ${buf.length}`; return null; }
      const type = IMAGE_TYPES.test(header) ? header : sniffImage(buf);
      if (!type) { lastImageError = `type ${header || '?'}`; return null; }
      return { type, data: buf };
    } catch (err) {
      lastImageError = err.name === 'AbortError' ? 'timeout' : err.message;
      if (attempt >= tries) return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}
let lastImageError = null;

// TikTok видео бетінің HTML-інен мұқаба сілтемесін алу (Apify-сыз). Алдымен
// шағын тік нұсқа (zoomCover 480 → ~270×480, ~20 КБ), болмаса толық cover.
const unescapeJson = (x) => x.replace(/\\u002F/g, '/').replace(/\\u0026/g, '&').replace(/\\\//g, '/');
async function coverFromPage(videoUrl, { fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  if (!/^https:\/\/(www\.)?tiktok\.com\//i.test(String(videoUrl || ''))) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(videoUrl, { signal: ctrl.signal, headers: { ...CDN_HEADERS, Accept: 'text/html', 'Accept-Language': 'en-US,en;q=0.9' } });
    if (!res.ok) { lastImageError = `page HTTP ${res.status}`; return null; }
    const html = await res.text();
    const zoom = html.match(/"zoomCover":\{[^}]*?"480":"([^"]+)"/);
    const cover = zoom || html.match(/"cover":"(https:[^"]+)"/) || html.match(/"originCover":"(https:[^"]+)"/);
    if (!cover) { lastImageError = html.length < 20000 ? 'page: блок/капча' : 'page: cover жоқ'; return null; }
    return unescapeJson(cover[1]);
  } catch (err) {
    lastImageError = err.name === 'AbortError' ? 'page timeout' : `page ${err.message}`;
    return null;
  } finally {
    clearTimeout(timer);
  }
}
const imageError = () => lastImageError;

const downloadAvatar = (url, opts) => downloadImage(url, opts);

module.exports = { ApifyError, downloadAvatar, downloadImage, imageError, sniffImage, startPostsRun, coverFromPage, setTokenSource, accountInfo, MAX_PER_PROFILE, incompleteProfiles, buildInput, buildPinnedInput, startRun, startPinnedRun, getRun, fetchItems, normalizeItem };
