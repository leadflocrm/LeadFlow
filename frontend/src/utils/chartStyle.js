// Theme-aware Recharts styling (CSS variables work in inline styles and SVG attributes).
export const tooltipStyle = {
  contentStyle: { background: 'var(--app-surface)', border: '1px solid var(--app-border)', borderRadius: 8, boxShadow: 'var(--sh-md)', padding: '8px 12px' },
  labelStyle: { color: 'var(--app-heading)', fontWeight: 600, marginBottom: 2 },
  itemStyle: { color: 'var(--app-text)' },
};
export const axisTick = { fill: 'var(--app-muted)', fontSize: 12 };
export const gridStroke = 'var(--app-border)';
