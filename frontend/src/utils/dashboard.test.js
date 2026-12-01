import { describe, it, expect } from 'vitest';
import { monthStats, change, dailyCounts, idleDays, daysLeft } from './dashboard';

const videos = [
  { departmentId: 1, postDay: '2026-12-01', views: 20000, likes: 10 },
  { departmentId: 1, postDay: '2026-12-03', views: 100, likes: 1 },
  { departmentId: 2, postDay: '2026-11-28', views: 500, likes: 2 },
  { departmentId: 9, postDay: '2026-12-02', views: 99999, isTeam: true },
];

describe('дэшборд есептеулері', () => {
  it('айдың алғашқы күндеріндегі жиынтық', () => {
    expect(monthStats(videos, 2)).toEqual({ videos: 1, views: 20000, likes: 10, hits: 1 });
    expect(monthStats(videos).videos).toBe(3);
  });

  it('өзгеріс пайызы', () => {
    expect(change(112, 100)).toBe(12);
    expect(change(5, 0)).toBeNull();
  });

  it('күндер бойынша видео саны', () => {
    const d = dailyCounts('2026-12', videos);
    expect(d).toHaveLength(31);
    expect(d[0].count).toBe(1);
    expect(d[1].count).toBe(0); // команда аккаунты саналмайды
  });

  it('үнсіз күндер', () => {
    expect(idleDays([1, 2, 3], videos, '2026-12-04')).toEqual({ 1: 1, 2: 6, 3: null });
  });

  it('қалған күндер', () => {
    expect(daysLeft('2026-12', '2026-12-30')).toBe(1);
    expect(daysLeft('2026-12', '2026-12-01')).toBe(30);
  });
});
