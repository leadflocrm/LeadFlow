import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AnalyticsDashboard from '../src/components/analytics/AnalyticsDashboard';

const authFetch = vi.fn();
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ authFetch }) }));
vi.mock('../src/components/ui/Charts', () => ({
  CardHead: () => null, RankBars: () => null, TrendChart: () => null,
  RangeChips: ({ onChange }) => <button onClick={() => onChange(7)}>7 days</button>
}));
afterEach(() => { cleanup(); authFetch.mockReset(); });
const report = {
  totals: { leads: 10, won: 3, contacted: 5, revenue: 900 },
  range: { from: '2026-01-01', to: '2026-01-30' }, sources: [], leaderboard: [], funnel: [], daily: []
};

it('shows a retry instead of false zeroes and prevents partial exports', async () => {
  authFetch.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, data: { ...report, truncated: true } });
  render(<AnalyticsDashboard />);
  fireEvent.click(await screen.findByText('Try again'));
  expect(await screen.findByText('30.0%')).toBeInTheDocument();
  expect(screen.getByText('Daily CSV')).toBeDisabled();
});
it('switches the query to seven inclusive UTC dates and handles zero leads', async () => {
  authFetch.mockResolvedValueOnce({ ok: true, data: report })
    .mockResolvedValueOnce({ ok: true, data: { ...report, totals: { leads: 0, won: 0, contacted: 0, revenue: 0 } } });
  render(<AnalyticsDashboard />);
  fireEvent.click(await screen.findByText('7 days'));
  expect(await screen.findByText('No wins yet')).toBeInTheDocument();
  const params = new URL(authFetch.mock.calls[1][0], 'https://example.test').searchParams;
  expect(Date.parse(params.get('to')) - Date.parse(params.get('from'))).toBe(6 * 86400000);
});
