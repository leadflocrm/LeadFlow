// Install prompt + push subscription helpers for the installable app.

let deferredPrompt = null;
const listeners = new Set();
export const onInstallAvailable = (fn) => { listeners.add(fn); fn(!!deferredPrompt); return () => listeners.delete(fn); };

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    listeners.forEach(fn => fn(true));
  });
  window.addEventListener('appinstalled', () => { deferredPrompt = null; listeners.forEach(fn => fn(false)); });
}

export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

export async function promptInstall() {
  if (!deferredPrompt) return false;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  deferredPrompt = null;
  listeners.forEach(fn => fn(false));
  return outcome === 'accepted';
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(err => console.error('[sw]', err));
  });
}

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const b64ToUint8 = (b64) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
};

export async function currentPushSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

// Returns { ok, message }.
export async function enablePush(authFetch, API) {
  if (!pushSupported()) {
    return { ok: false, message: isIOS() && !isStandalone() ? 'On iPhone, first add the app to your Home Screen (Share → Add to Home Screen), then turn on alerts from there.' : 'This browser does not support notifications.' };
  }
  const k = await authFetch(`${API}/api/push/key`);
  if (!k.ok || !k.data.enabled) return { ok: false, message: 'Phone alerts are not set up on the server yet.' };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, message: 'Notifications were blocked. Allow them in your browser settings.' };
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription())
    || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(k.data.publicKey) });
  const r = await authFetch(`${API}/api/push/subscribe`, { method: 'POST', body: JSON.stringify({ subscription: sub.toJSON() }) });
  return { ok: r.ok, message: r.data?.message };
}

export async function disablePush(authFetch, API) {
  const sub = await currentPushSubscription();
  if (!sub) return;
  await authFetch(`${API}/api/push/unsubscribe`, { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) });
  await sub.unsubscribe();
}
