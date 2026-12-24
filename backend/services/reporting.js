const DAY = 86400000;
const invalid = message => Object.assign(new Error(message), { status: 400 });

export function parseRange(query, now = new Date()) {
  function midnight(value) {
    const date = new Date(value + 'T00:00:00.000Z');
    if (typeof value !== 'string' || !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value) throw invalid('Invalid date range.');
    return date;
  }
  const end = midnight(query.to ?? now.toISOString().slice(0, 10));
  const from = query.from === undefined ? new Date(+end - 29 * DAY) : midnight(query.from);
  if (from > end) throw invalid('Invalid date range.');
  if (+end - from >= 400 * DAY) throw invalid('Pick a range of 400 days or less.');
  return { from, to: new Date(+end + DAY - 1) };
}

// Request an exact count on the first page so lower database page caps cannot
// silently turn a partial report into a complete one. Every query orders by id.
export async function readRows(build, limit = 50000) {
  const rows = [];
  let total;
  do {
    const start = rows.length;
    const { data, count, error } = await build(start === 0 ? { count: 'exact' } : {})
      .order('id').range(start, Math.min(start + 999, limit - 1));
    if (error) throw error;
    if (!start) {
      if (!Number.isSafeInteger(count) || count < 0) throw new Error('Missing report count');
      total = count;
    }
    if (!data?.length && start < total) throw new Error('Incomplete report');
    rows.push(...data);
  } while (rows.length < Math.min(total, limit));
  return { rows, truncated: total > limit };
}
