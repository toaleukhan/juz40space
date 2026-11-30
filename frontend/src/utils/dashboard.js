// «Басты» дэшбордтың таза есептеулері (сынақпен тексеріледі).

import { daysOfMonth } from './tiktok';

export const VIRAL_VIEWS = 15000;
const dayNo = (iso) => Number(String(iso).slice(8, 10));

// Айдың алғашқы `upto` күніндегі жиынтық (өткен аймен әділ салыстыру үшін)
export function monthStats(videos, upto = 31) {
  const list = videos.filter((v) => !v.isTeam && dayNo(v.postDay) <= upto);
  return {
    videos: list.length,
    views: list.reduce((a, v) => a + (v.views || 0), 0),
    likes: list.reduce((a, v) => a + (v.likes || 0), 0),
    hits: list.filter((v) => (v.views || 0) >= VIRAL_VIEWS).length,
  };
}

// Өзгеріс пайызы; салыстыратын нәрсе болмаса — null
export function change(now, before) {
  if (!before) return null;
  return Math.round(((now - before) / before) * 100);
}

// Ай күндері бойынша видео саны
export function dailyCounts(month, videos) {
  const by = {};
  videos.forEach((v) => { if (!v.isTeam) by[v.postDay] = (by[v.postDay] || 0) + 1; });
  return daysOfMonth(month).map((d) => ({ ...d, count: by[d.iso] || 0 }));
}

// Әр бөлім соңғы видеодан бері неше күн үнсіз тұр (күнтізбелік күн).
// Бұрын ешқашан видео салмаса — null.
export function idleDays(deptIds, videos, today) {
  const last = {};
  videos.forEach((v) => {
    if (v.isTeam || !v.postDay) return;
    if (!last[v.departmentId] || v.postDay > last[v.departmentId]) last[v.departmentId] = v.postDay;
  });
  const t = Date.parse(`${today}T00:00:00Z`);
  return Object.fromEntries(deptIds.map((id) => [id,
    last[id] ? Math.round((t - Date.parse(`${last[id]}T00:00:00Z`)) / 864e5) : null]));
}

// Айдың соңына дейін қалған жұмыс күндері (бүгінді санамаймыз)
export function workdaysLeft(month, today) {
  return daysOfMonth(month).filter((d) => !d.weekend && d.iso > today).length;
}
