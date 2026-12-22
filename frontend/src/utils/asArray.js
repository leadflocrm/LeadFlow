// API list responses must be arrays. An error body ({ message }) or an HTML page served
// by a misrouted request would otherwise crash any screen that calls .filter/.map on it.
export const asArray = (v) => (Array.isArray(v) ? v : []);
