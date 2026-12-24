import { dashboardReport } from '../src/utils/dashboardReport';
import { it, expect, vi } from 'vitest';

const report = { totals: { leads: 1 }, range: { from: '2026-12-01', to: '2026-12-07' },
  daily: [], sources: [], funnel: [], campaigns: [] };
it('uses the current API without downloading individual leads', async () => {
  const current = { ...report, recent: [], statuses: [] };
  const fetch = vi.fn();
  expect(await dashboardReport(current, fetch)).toBe(current);
  expect(fetch).not.toHaveBeenCalled();
});
it('restores missing dashboard fields from the older API using UTC dates', async () => {
  const rows = [{ createdAt: '2026-12-08T00:01:00+05:30', priority: 'high', dealValue: 10 },
    { createdAt: '2026-12-08T00:00:00Z' }, { createdAt: '2026-11-30T23:59:59Z' }];
  const result = await dashboardReport(report, async () => ({ok:true, data:rows}));
  expect(result.hot).toBe(1);
  expect(result.statuses).toEqual([{ label:'New', value:1 }]);
  expect(result.recent).toHaveLength(1);
  expect(result.recent[0].deal_value).toBe(10);
  expect(result.truncated).toBe(false);
});
it('flags a partial report and never turns an API error into zero', async () => {
  expect((await dashboardReport(report, async () => ({ok:true, data:[]}))).truncated).toBe(true);
  await expect(dashboardReport(report, async () => ({ok:false}))).rejects.toThrow();
});
