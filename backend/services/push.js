import webpush from 'web-push';
import supabase from '../config/supabaseClient.js';

// Web Push (works on Android, desktop, and iOS 16.4+ when the app is installed to the home screen).
let configured = null;
export const pushConfigured = () => {
  if (configured !== null) return configured;
  const { VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: priv, VAPID_SUBJECT: subj } = process.env;
  configured = !!(pub && priv);
  if (configured) webpush.setVapidDetails(subj || 'mailto:support@example.com', pub, priv);
  return configured;
};
export const publicKey = () => process.env.VAPID_PUBLIC_KEY || null;

// Fire-and-forget push to all of a user's devices. Expired subscriptions are removed.
export async function pushToUser(userId, { title, body, url = '/app/today', tag, urgent = false }) {
  if (!pushConfigured() || !userId) return;
  const { data: subs } = await supabase.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', userId);
  const payload = JSON.stringify({ title, body, url, tag, urgent });
  await Promise.all((subs || []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: urgent ? 600 : 3600, urgency: urgent ? 'high' : 'normal' });
      await supabase.from('push_subscriptions').update({ last_used_at: new Date().toISOString() }).eq('id', s.id);
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await supabase.from('push_subscriptions').delete().eq('id', s.id);
      else console.error('[push]', e.statusCode || '', e.message);
    }
  }));
}
