// During a rolling deployment the older ROI endpoint has no recent-lead
// section. Use the existing scoped leads endpoint only for that API version.
export async function dashboardReport(report, loadLeads) {
  if (!report?.totals || !report.range || !['funnel', 'campaigns', 'sources', 'daily'].every(key => Array.isArray(report[key]))) {
    throw new Error('Invalid report');
  }
  if (Array.isArray(report.recent) && Array.isArray(report.statuses)) return report;
  const response = await loadLeads();
  if (!response.ok || !Array.isArray(response.data)) throw new Error('Failed to load leads');
  const { from, to } = report.range;
  const counts = new Map();
  let hot = 0;
  const recent = [];
  for (const lead of response.data) {
    const created = lead.created_at ?? lead.createdAt;
    const time = Date.parse(created);
    if (!Number.isFinite(time)) continue;
    const date = new Date(time).toISOString().slice(0, 10);
    if (date < from || date > to) continue;
    const status = lead.status || 'New';
    counts.set(status, (counts.get(status) || 0) + 1);
    if (status === 'New' && lead.priority === 'high') hot++;
    recent.push({ ...lead, status, created_at: created, deal_value: lead.deal_value ?? lead.dealValue });
  }
  recent.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const statuses = Array.from(counts, ([label, value]) => ({ label, value })).sort((a,b) => b.value - a.value);
  return { ...report, hot, statuses, recent: recent.slice(0, 10),
    truncated: Boolean(report.truncated || recent.length !== report.totals.leads) };
}
