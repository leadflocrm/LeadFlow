import { parseRange, readRows } from '../services/reporting.js';

test.each(['2026-02-29', 'no', '', ['2026-01-01'], '2026-04-31'])('rejects invalid date %j', from => {
  expect(() => parseRange({ from })).toThrow('Invalid date');
});
test('UTC ranges include both endpoints and enforce 400 days', () => {
  const { from, to } = parseRange({ to: '2024-03-01' });
  expect(from.toISOString()).toBe('2024-02-01T00:00:00.000Z');
  expect(to.toISOString()).toBe('2024-03-01T23:59:59.999Z');
  expect(() => parseRange({ from: '2023-01-01', to: '2025-01-01' })).toThrow('400');
  expect(() => parseRange({ from: '2024-02-01', to: '2024-01-01' })).toThrow();
});
const query = (rows, total = rows.length) => opts => ({
  order(key) {
    expect(key).toBe('id');
    return { range: (i, j) => ({ count: opts.count ? total : null, data: rows.slice(i, Math.min(i + 2, j + 1)) }) };
  }
});
test('page caps, empty results and exact truncation', async () => {
  expect(await readRows(query([]))).toEqual({ rows: [], truncated: false });
  expect(await readRows(query([1,2,3]), 3)).toEqual({ rows: [1,2,3], truncated: false });
  expect(await readRows(query([1,2,3,4]), 3)).toEqual({ rows: [1,2,3], truncated: true });
  await expect(readRows(query([1], 2))).rejects.toThrow('Incomplete');
});
