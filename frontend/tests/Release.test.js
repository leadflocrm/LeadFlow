import { checkReleaseConfig } from '../releaseConfig';

const good = {
  VITE_API_URL: 'https://api.example.com',
  VITE_SUPABASE_URL: 'https://example.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'sb_publishable_example'
};

it('accepts public HTTPS deployment settings', () => expect(() => checkReleaseConfig(good)).not.toThrow());
it.each([
  { VITE_API_URL: 'http://localhost:5050' },
  { VITE_API_URL: 'https://your-backend.onrender.com' },
  { VITE_SUPABASE_URL: '' },
  { VITE_SUPABASE_ANON_KEY: 'sb_secret_example' },
  { VITE_UI_PREVIEW: '1' }
])('rejects incomplete or preview release settings', override => {
  expect(() => checkReleaseConfig({ ...good, ...override })).toThrow();
});
