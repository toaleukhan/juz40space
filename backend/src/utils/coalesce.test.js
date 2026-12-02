import { describe, it, expect, vi } from 'vitest';
const { coalesce, bytesCache } = require('./coalesce');

describe('coalesce', () => {
  it('қатар келген бірдей сұранысқа бір рет, кейінгіге қайта істейді', async () => {
    const once = coalesce();
    const work = vi.fn(async () => 1);
    await Promise.all([once('a', work), once('a', work), once('b', work)]);
    expect(work).toHaveBeenCalledTimes(2);
    await once('a', work);
    expect(work).toHaveBeenCalledTimes(3);
  });
  it('қате жадта қалмайды', async () => {
    const once = coalesce();
    await expect(once('a', async () => { throw new Error('x'); })).rejects.toThrow('x');
    expect(await once('a', async () => 2)).toBe(2);
  });
});

describe('bytesCache', () => {
  it('шектен асса, ең көп уақыт қолданылмағанын шығарады', () => {
    const c = bytesCache(10);
    c.set('a', 'A', 4); c.set('b', 'B', 4);
    c.get('a');
    c.set('c', 'C', 4);
    expect([c.get('a'), c.get('b'), c.get('c')]).toEqual(['A', undefined, 'C']);
    c.set('big', 'X', 11);
    expect(c.get('big')).toBeUndefined();
  });
});
