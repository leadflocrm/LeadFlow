// Only public browser configuration belongs here. Never include actual values in errors.
export function checkReleaseConfig(env) {
  for (const key of ['VITE_API_URL', 'VITE_SUPABASE_URL']) {
    let url;
    try { url = new URL(env[key]); } catch { throw new Error('Missing or invalid ' + key); }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        ['localhost', '127.0.0.1', '[::1]', 'your-backend.onrender.com', 'your_project.supabase.co'].includes(url.hostname)) {
      throw new Error('Set ' + key + ' to a public HTTPS URL');
    }
  }
  const key = env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!key || key === 'your_supabase_anon_public_key' || key.startsWith('sb_secret_')) {
    throw new Error('Set VITE_SUPABASE_ANON_KEY to the public Supabase key');
  }
  if (env.VITE_UI_PREVIEW === '1') throw new Error('Remove VITE_UI_PREVIEW from release builds');
}
