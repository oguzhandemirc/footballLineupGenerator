import type { CapacitorConfig } from '@capacitor/cli';

// Uygulama canlı siteyi yükler: arayüz düzeltmeleri mağaza sürümü beklemeden telefonlara gelir.
// Geliştirmede başka adres: CAP_SERVER_URL=http://192.168.1.20:5173 pnpm cap:sync
// (Vite'ı `pnpm dev:web --host` ile ağa aç; /api isteklerini Vite :8787'ye aktarır.)
const serverUrl = process.env.CAP_SERVER_URL || 'https://kadrom.com.tr';

const config: CapacitorConfig = {
  appId: 'tr.com.kadrom.app',
  appName: 'Kadrom',
  // Yedek: server.url kaldırılırsa paketlenen dist/ açılır (API göreli yol kullandığı için tek başına çalışmaz).
  webDir: 'dist',
  backgroundColor: '#070708',
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith('http://'),
    // Site açılamazsa (internet yok) paketteki bu sayfa gösterilir: public/offline.html.
    errorPath: 'offline.html',
  },
  ios: {
    // Sayfa çentiğin altına kadar uzanır; boşlukları CSS env(safe-area-inset-*) verir.
    contentInset: 'never',
    backgroundColor: '#070708',
  },
  android: {
    backgroundColor: '#070708',
  },
  plugins: {
    FirebaseMessaging: {
      // Uygulama açıkken gelen bildirim de banner olarak görünsün.
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
  experimental: {
    ios: {
      spm: {
        // SwiftPM paket kimliği çakışmasını önler (eklentinin README'si).
        packageOptions: {
          '@capacitor-firebase/messaging': { symlink: true },
        },
      },
    },
  },
};

export default config;
