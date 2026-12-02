import { describe, it, expect, beforeAll, afterAll } from 'vitest';
const express = require('express');
const { apiLimiter, publicMediaLimiter } = require('./security');

let server;
let base;
beforeAll(async () => {
  const app = express();
  app.use(apiLimiter);
  app.use(publicMediaLimiter);
  app.use((req, res) => res.json({ ok: 1 }));
  await new Promise((ok) => { server = app.listen(0, ok); });
  base = `http://localhost:${server.address().port}`;
});
afterAll(() => server.close());

const hit = async (path, n, method = 'GET') => {
  const out = [];
  for (let i = 0; i < n; i += 1) out.push((await fetch(base + path, { method })).status);
  return out.filter((s) => s === 429).length;
};

describe('бөлісу бетінің лимиті', () => {
  it('бір IP-ден 100-ден көп ашық сұраныс өтеді', async () => {
    expect(await hit('/api/tiktok/covers/1', 120)).toBe(0);
    expect(await hit('/api/tiktok/avatars/1?v=1', 60)).toBe(0);
    expect(await hit('/api/tiktok/public/report/t', 60)).toBe(0);
  });
  it('басқа жолдар мен POST бұрынғыдай 100-мен шектеледі', async () => {
    expect(await hit('/api/tiktok/covers/1', 50, 'POST') + await hit('/api/tiktok/overview', 70)).toBe(20);
  });
});
