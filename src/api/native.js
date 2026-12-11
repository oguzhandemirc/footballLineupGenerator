// Mobil uygulama (Capacitor) köprüsü. Web sitesinde hiçbir şey yapmaz.
// Uygulama canlı siteyi (kadrom.com.tr) yükler; Capacitor köprüsü sayfaya enjekte edilir ve
// isNativePlatform() yalnız uygulamanın içinde true döner.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { api, getToken } from './client';

export const isNative = Capacitor.isNativePlatform();
const platform = Capacitor.getPlatform(); // 'ios' | 'android' | 'web'

// Eklentiler adlarıyla kaydedilir: @capacitor-firebase/messaging paketinin web kodu firebase JS SDK'sını
// içe aktarır; web paketine girmesin diye yalnız yerel köprü kullanılır.
const Messaging = isNative ? registerPlugin('FirebaseMessaging') : null;
const App = isNative ? registerPlugin('App') : null;

const PUSH_TOKEN_KEY = 'kadrom:push-token';

function storedToken() {
  try {
    return window.localStorage.getItem(PUSH_TOKEN_KEY);
  } catch {
    return null;
  }
}

function storeToken(token) {
  try {
    if (token) window.localStorage.setItem(PUSH_TOKEN_KEY, token);
    else window.localStorage.removeItem(PUSH_TOKEN_KEY);
  } catch {
    // depolama kapalıysa çıkışta belirteç silinemez; sunucu geçersiz belirteci zaten temizler
  }
}

async function sendToken(token) {
  if (!token) return;
  await api('/me/devices', { method: 'POST', body: { token, platform } });
  storeToken(token);
}

/** Bildirimdeki hash yolunu aç: "/g/<grup>/gecmis/<maç>" gibi. */
function openPath(path) {
  if (typeof path !== 'string' || !path.startsWith('/')) return;
  window.location.hash = path;
}

let started = false;

/** Uygulama açılışında bir kez: bildirime dokunma, belirteç yenilenmesi, Android geri tuşu. */
export function initNative() {
  if (!isNative || started) return;
  started = true;

  // Android 8+: bildirim sesi kanala bağlı. Sunucu FCM mesajında aynı kanal kimliğini yollar (server/push.js).
  // Kanal bir kez kurulunca sesi değişmez; ses değişirse yeni kanal kimliği gerekir.
  if (platform === 'android') {
    Messaging.createChannel({
      id: 'kadrom_mac',
      name: 'Maç bildirimleri',
      description: 'Maç sonrası puanlama ve sonuç hatırlatmaları',
      importance: 4, // yüksek: sesli ve üstten açılır
      sound: 'kadrom_whistle.wav', // res/raw/kadrom_whistle.wav (scripts/sounds.js)
      vibration: true,
      visibility: 1,
    }).catch(() => {});
  }

  Messaging.addListener('notificationActionPerformed', (e) => openPath(e?.notification?.data?.path));
  // Belirteç değişirse (uygulama yeniden kuruldu, FCM yeniledi) oturum açıksa sunucuya yeniden yaz.
  Messaging.addListener('tokenReceived', (e) => {
    if (e?.token && getToken() && storedToken() !== e.token) sendToken(e.token).catch(() => {});
  });

  App.addListener('backButton', ({ canGoBack }) => {
    // Açık pencere varsa önce onu kapat (Sheet Escape tuşunu dinler).
    if (document.querySelector('[role="dialog"]')) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      return;
    }
    const atHome = /^#?\/?$/.test(window.location.hash);
    if (atHome) App.exitApp();
    else if (canGoBack) window.history.back();
    else window.location.hash = '/';
  });
}

let asked = false;

/**
 * Giriş yapılmış ve en az bir grup varken çağrılır: bildirim izni ister (ilk seferde sistem sorusu çıkar),
 * izin verildiyse FCM belirtecini sunucuya kaydeder. Hata sessizce yutulur: bildirim olmadan da uygulama çalışır.
 */
export async function registerPush() {
  if (!isNative || asked) return;
  asked = true;
  try {
    let { receive } = await Messaging.checkPermissions();
    if (receive === 'prompt' || receive === 'prompt-with-rationale') {
      ({ receive } = await Messaging.requestPermissions());
    }
    if (receive !== 'granted') return;
    const { token } = await Messaging.getToken();
    await sendToken(token);
  } catch (e) {
    // Firebase ayar dosyası olmayan derlemede getToken "unavailable" döner.
    console.warn('push kaydı yapılamadı', e?.message ?? e);
  }
}

/** Çıkıştan önce (oturum belirteci hâlâ geçerliyken): bu cihaza artık bildirim gitmesin. */
export async function unregisterPush({ server = true } = {}) {
  asked = false;
  const token = storedToken();
  if (!token) return;
  storeToken(null);
  if (server) {
    await api(`/me/devices/${encodeURIComponent(token)}`, { method: 'DELETE' }).catch(() => {});
  }
}
