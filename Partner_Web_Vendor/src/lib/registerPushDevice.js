import { api } from '../api';

/**
 * registerPushDevice (stage-3b) — client half of the push foundation.
 *
 * Call after login (and on token refresh). Safe no-op everywhere push
 * is not available yet:
 *   - Web build: returns { registered: false, reason: 'web' } until a
 *     Firebase web config + service worker exist.
 *   - Capacitor build without @capacitor/push-notifications installed
 *     or without google-services.json: returns a reason, never throws.
 * Server side is env-gated too (FCM_*), so registering early is fine:
 * tokens are stored and start receiving once Issa activates Firebase.
 *
 * Usage:  registerPushDevice('partner') // or 'shopper' / 'admin'
 */
export async function registerPushDevice(app = 'shopper') {
  try {
    const cap = globalThis.Capacitor;
    const plugin = cap?.Plugins?.PushNotifications;
    if (!cap?.isNativePlatform?.() || !plugin) {
      return { registered: false, reason: 'not_native_or_plugin_missing' };
    }
    const perm = await plugin.requestPermissions();
    if (perm.receive !== 'granted') return { registered: false, reason: 'permission_denied' };

    const token = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('registration_timeout')), 15_000);
      plugin.addListener('registration', (t) => { clearTimeout(timeout); resolve(t.value); });
      plugin.addListener('registrationError', (e) => { clearTimeout(timeout); reject(e); });
      plugin.register();
    });

    const platform = cap.getPlatform?.() === 'ios' ? 'ios' : 'android';
    await api('/api/devices', { method: 'POST', body: { token, platform, app } });
    try { localStorage.setItem('yobou:pushToken', token); } catch { /* private mode */ }
    return { registered: true };
  } catch (err) {
    return { registered: false, reason: String(err?.message || err || 'unknown') };
  }
}

/** Call on logout so the next account on this phone gets no pushes. */
export async function unregisterPushDevice() {
  try {
    const token = localStorage.getItem('yobou:pushToken');
    if (!token) return { removed: 0 };
    const r = await api('/api/devices', { method: 'DELETE', body: { token } });
    localStorage.removeItem('yobou:pushToken');
    return r;
  } catch {
    return { removed: 0 };
  }
}
