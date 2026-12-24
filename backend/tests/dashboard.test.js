import { jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const rows = {
  users: [{ id: 'a', name: 'Sam', role: 'agent' }],
  leads: [
    { id: '1', name: 'First', source: 'Web', status: 'Signed', deal_value: '1500', assigned_to: 'a', created_at: '2026-01-01T07:30:00Z' },
    { id: '2', name: 'Latest', source: 'Web', status: 'New', priority: 'high', created_at: '2026-01-03T23:59:59.999900Z' }
  ],
  ad_spend_daily: []
};
const db = { from(table) {
  return {
    select() { return this; },
    eq(key, value) {
      expect([key, value]).toEqual(['account_id', 'tenant']);
      return this;
    },
    maybeSingle() { return { data: { won_statuses: ['Signed'] } }; },
    gte() { return this; },
    lt(key, value) { expect(value).toBe('2026-01-04T00:00:00.000Z'); return this; },
    lte() { return this; },
    order() { return this; },
    range() { return { data: rows[table], count: rows[table].length }; }
  };
} };
jest.unstable_mockModule('../config/supabaseClient.js', () => ({ default: db }));
jest.unstable_mockModule('../middleware/auth.js', () => ({
  auth(req, res, next) { req.user = { accountId: 'tenant', role: 'admin' }; next(); }
}));
const { default: marketing } = await import('../routes/marketing.js');
const app = express().use(marketing());
const path = '/api/marketing/roi?from=2026-01-01&to=2026-01-03';

test('dashboard and analytics agree on custom wins and empty days', async () => {
  const { body } = await request(app).get(path + '&dashboard=1').expect(200);
  expect(body.hot).toBe(1);
  expect(body.recent.map(l => l.id)).toEqual(['2', '1']);
  expect(body.totals).toMatchObject({ leads: 2, revenue: 1500, won: 1 });
  expect(body.daily.map(d => d.leads)).toEqual([1, 0, 1]);
  expect(body.leaderboard[0].name).toBe('Sam');
  const { body: analytics } = await request(app).get(path).expect(200);
  expect(analytics.totals).toEqual(body.totals);
  expect(analytics.recent).toBeUndefined();
});
test('invalid calendar days return 400', async () => {
  await request(app).get('/api/marketing/roi?from=2026-02-30').expect(400);
});
