// Turns CSV (or tab-separated) text into lead objects for POST /api/leads/bulk.

// Header spellings people commonly use, mapped to the lead field they mean.
const FIELDS = {
  name: 'name', 'full name': 'name', fullname: 'name', 'lead name': 'name', 'contact name': 'name',
  email: 'email', 'email address': 'email', 'e-mail': 'email', mail: 'email',
  phone: 'phone', mobile: 'phone', 'phone number': 'phone', 'mobile number': 'phone', contact: 'phone', whatsapp: 'phone',
  company: 'companyName', 'company name': 'companyName', organisation: 'companyName', organization: 'companyName', business: 'companyName',
  source: 'source', status: 'status',
  value: 'dealValue', 'deal value': 'dealValue', amount: 'dealValue', budget: 'dealValue',
};

// Splits text into rows of cells. Handles quoted cells that contain commas, quotes ("") or line breaks.
export function parseRows(text, delimiter) {
  const src = String(text || '').replace(/^\uFEFF/, ''); // Excel adds a byte-order mark
  const firstLine = src.split(/\r?\n/, 1)[0] || '';
  const d = delimiter || (firstLine.split('\t').length > firstLine.split(',').length ? '\t'
    : firstLine.split(';').length > firstLine.split(',').length ? ';' : ',');
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell.trim() === '') { quoted = true; cell = ''; }
    else if (ch === d) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell.trim()); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows.filter(r => r.some(c => c !== ''));
}

// Returns { leads, skipped, unknownHeaders }. Rows without a name are skipped: the database requires one.
export function parseLeadCsv(text) {
  const [header, ...body] = parseRows(text);
  if (!header) return { leads: [], skipped: 0, unknownHeaders: [] };
  const keys = header.map(h => FIELDS[h.toLowerCase().replace(/[_\s]+/g, ' ').trim()] || null);
  const unknownHeaders = header.filter((h, i) => !keys[i] && h);
  const leads = [];
  let skipped = 0;
  for (const vals of body) {
    const lead = {};
    keys.forEach((k, i) => {
      const v = vals[i];
      if (!k || v === undefined || v === '' || lead[k] !== undefined) return;
      lead[k] = k === 'dealValue' ? Number(String(v).replace(/[^\d.-]/g, '')) || 0 : v;
    });
    if (lead.name) leads.push(lead); else skipped++;
  }
  return { leads, skipped, unknownHeaders };
}
