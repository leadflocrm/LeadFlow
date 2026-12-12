// Single place for the Graph API version and request handling. Meta retires Marketing API
// versions after roughly a year: bump the default here (or set META_GRAPH_VERSION) when it does.
// Versions and end dates: https://developers.facebook.com/docs/marketing-api/marketing-api-changelog
export const graphVersion = () => (/^v\d+\.\d+$/.test(process.env.META_GRAPH_VERSION || '') ? process.env.META_GRAPH_VERSION : 'v27.0');
export const graphUrl = () => `https://graph.facebook.com/${graphVersion()}`;
export const oauthDialogUrl = () => `https://www.facebook.com/${graphVersion()}/dialog/oauth`;

const encode = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

// Objects and arrays in `params` are sent as JSON, which is what Meta expects for nested fields.
export const metaGraph = async (path, { token, method = 'GET', params = {} } = {}) => {
  const url = new URL(path.startsWith('http') ? path : `${graphUrl()}${path}`);
  const init = { method, headers: {} };
  if (token) init.headers.Authorization = `Bearer ${token}`;
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null);
  if (method === 'GET') entries.forEach(([k, v]) => url.searchParams.set(k, encode(v)));
  else {
    init.headers['Content-Type'] = 'application/x-www-form-urlencoded';
    init.body = new URLSearchParams(entries.map(([k, v]) => [k, encode(v)])).toString();
  }
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    // error_user_msg is written for advertisers ("Your budget is too low…"); message is for developers.
    const e = json.error || {};
    const text = e.error_user_msg ? [e.error_user_title, e.error_user_msg].filter(Boolean).join(': ') : e.message;
    throw Object.assign(new Error(text || `Meta API error (${res.status})`), { status: 400, metaCode: e.code });
  }
  return json;
};
