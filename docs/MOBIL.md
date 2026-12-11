# Kadrom mobil uygulaması (iOS ve Android)

Uygulama Capacitor ile yapıldı ve **canlı siteyi** (`https://kadrom.com.tr`) açar. Arayüz düzeltmeleri sunucuya
yüklendiği an telefonlara da gelir; mağazaya yeni sürüm yalnız yerel tarafta (eklenti, izin, simge, ses) bir şey
değişince gerekir. Yerel özellikler yalnız uygulamanın içinde çalışır (`src/api/native.js`); web sitesinde değişen bir şey yok.

| | |
|---|---|
| Paket kimliği (iOS bundle id ve Android applicationId) | `tr.com.kadrom.app` |
| Uygulama adı | Kadrom |
| Gizlilik politikası adresi | `https://kadrom.com.tr/#/gizlilik` |
| Capacitor | 8.x (`@capacitor-firebase/messaging` 8.7 Capacitor 8 için; 9'a eklenti 9 çıkınca geçilir) |

Hazır olanlar: `ios/` ve `android/` projeleri, push bildirimi (FCM), Android geri tuşu, bildirime dokununca ilgili
ekranın açılması, hesabı silme, gizlilik sayfası, simge ve açılış ekranı, internet yokken `public/offline.html`.
Projeler Firebase dosyaları **olmadan da** derlenir; o durumda bildirim yoktur, geri kalan her şey çalışır.

## Senin yapman gerekenler

### 0. İletişim adresi

Gizlilik sayfasındaki iletişim adresi şimdilik `destek@kadrom.com.tr` (`src/screens/PrivacyScreen.jsx`, `CONTACT_EMAIL`).
Bu kutu yoksa aç ya da gerçekten okuduğun bir adresle değiştir; mağazalar destek ve gizlilik için çalışan bir adres ister.

### 1. Apple

1. [Apple Developer Program](https://developer.apple.com/programs/) üyeliği (yıllık 99 USD). Kişisel ya da şirket hesabı.
2. Certificates, Identifiers & Profiles → **Identifiers** → `+` → App IDs → App.
   Bundle ID: `tr.com.kadrom.app` (Explicit). Capabilities listesinde **Push Notifications** işaretle.
3. **Keys** → `+` → ad: "Kadrom APNs", **Apple Push Notifications service (APNs)** işaretle → indir.
   `AuthKey_XXXXXXXXXX.p8` dosyası yalnız bir kez indirilir; sakla. Key ID'yi ve hesabın **Team ID**'sini not et.
4. [App Store Connect](https://appstoreconnect.apple.com) → Uygulamalar → `+` → Yeni uygulama:
   platform iOS, ad "Kadrom", birincil dil Türkçe, bundle ID `tr.com.kadrom.app`, SKU örn. `kadrom-ios`.

### 2. Firebase

1. [Firebase konsolu](https://console.firebase.google.com) → proje ekle (örn. "kadrom"). Google Analytics gerekmez.
2. **iOS uygulaması ekle**: bundle ID `tr.com.kadrom.app`. `GoogleService-Info.plist` dosyasını indir ve
   `ios/App/App/GoogleService-Info.plist` yoluna koy. Xcode'a eklemen gerekmez: derleme aşaması
   ("Copy GoogleService-Info.plist") dosya varsa pakete kopyalar.
3. **Android uygulaması ekle**: paket adı `tr.com.kadrom.app`. `google-services.json` dosyasını indir ve
   `android/app/google-services.json` yoluna koy. Gradle eklentisi dosyayı görünce kendini açar.
4. Proje ayarları → **Cloud Messaging** → Apple app configuration → **APNs Authentication Key** → yükle:
   1. adımdaki `.p8`, Key ID ve Team ID.
5. Proje ayarları → **Service accounts** → **Generate new private key** → bir JSON iner. Bu dosya gizli; repoya koyma.

İki ayar dosyası `.gitignore`'da (repoya girmez). Gizli değiller ama yalnız derleme yapılan makinede dursunlar.

### 3. Sunucu (bildirim gönderimi)

```sh
# Kendi bilgisayarında, 2.5'te inen JSON için:
base64 -i kadrom-firebase-adminsdk-xxxx.json | tr -d '\n'
```

Çıkan tek satırı sunucuda `/opt/stack/apps/kadrom/.env` dosyasına ekle:

```
FCM_SERVICE_ACCOUNT_B64=eyJ0eXBlIjoic2VydmljZV9hY2NvdW50Ii...
```

`deploy/docker-compose.yml` `env_file: ../.env` ile `.env`'deki her değişkeni konteynere aktarır; ek ayar gerekmez.
Sonra her zamanki gibi `docker compose -f deploy/docker-compose.yml --env-file .env up -d --build`.
Değişken yoksa sunucu açılışta "push: FCM_SERVICE_ACCOUNT_B64 yok" yazar ve bildirim göndermez; başka hiçbir şey etkilenmez.
Yeni tablolar (`devices`, `notifications_sent`) açılışta `005_devices_notifications.sql` ile kendiliğinden kurulur.

### 4. Bildirim sesi

Bildirimler "kadrom_whistle" sesiyle çalar (`server/push.js`: iOS `kadrom_whistle.caf`, Android kanal `kadrom_mac`).
Kaynak dosya `resources/sounds/kadrom_whistle.wav`. `pnpm cap:sync` (ya da yalnız `pnpm cap:sounds`) bunu:

- `ios/App/App/kadrom_whistle.caf` olarak dönüştürür (`afconvert`, macOS) ve Xcode projesinin kaynaklarına ekler,
- `android/app/src/main/res/raw/kadrom_whistle.wav` olarak kopyalar.

Kaynak yoksa betik uyarı yazıp geçer; bildirimler o zaman varsayılan sesle çalar. iOS sesi en çok 30 saniye olabilir.
Android'de ses, uygulama ilk açıldığında kurulan `kadrom_mac` kanalına bağlanır ve sonradan değiştirilemez:
sesi değiştirirsen kanal kimliğini de değiştir (`src/api/native.js` ve `server/push.js`, AndroidManifest'teki varsayılan kanal).

### 5. iOS derleme ve App Store

```sh
pnpm install
pnpm cap:ios            # derler, senkronlar, sesi koyar, Xcode'u açar
```

Xcode'da:

1. App hedefi → **Signing & Capabilities** → Team: kendi takımın. "Automatically manage signing" açık kalsın.
   Push Notifications ve Background Modes (Remote notifications) yetkileri projede hazır (`App.entitlements`, `Info.plist`).
2. Gerçek iPhone'da dene: bildirim izni ilk grubun olduğunda sorulur.
3. Sürüm: General → Version (`1.0`) ve Build (`1`); her yüklemede Build'i artır.
4. Üst menü: hedef "Any iOS Device (arm64)" → **Product → Archive** → Organizer → **Distribute App** → App Store Connect.

Komut satırından aynı iş (takım kimliğini yaz):

```sh
cd ios/App
xcodebuild -project App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath build/Kadrom.xcarchive \
  DEVELOPMENT_TEAM=XXXXXXXXXX archive
```

App Store Connect'te: ekran görüntüleri (6.9" ve 6.5" iPhone), açıklama, anahtar kelimeler, destek adresi,
**Gizlilik Politikası URL'si** `https://kadrom.com.tr/#/gizlilik`, App Privacy formu (toplanan veriler: kullanıcı adı ve
ad, fotoğraf, kullanıcı içeriği/oyun verisi, cihaz kimliği (push belirteci); izleme yok, reklam yok), yaş sınırı 4+.
**İnceleme için deneme hesabı** ver (örn. bir gruba üye bir kullanıcı adı ve şifre) ve notta uygulamanın ne işe yaradığını yaz.

### 6. Android derleme ve Google Play

Java 21 gerekir. Android Studio içindeki JDK 25 bu Gradle sürümüyle (8.14) çalışmaz ("Unsupported class file major
version 69"); Homebrew `openjdk@21` kullan (Android Studio'da: Settings → Build Tools → Gradle → Gradle JDK = 21):

```sh
export JAVA_HOME="/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home"
pnpm cap:sync
cd android
./gradlew assembleDebug        # deneme: app/build/outputs/apk/debug/app-debug.apk
```

Play'e yükleme için imzalı paket (AAB):

1. Bir kez yükleme anahtarı oluştur ve **yedekle** (kaybolursa Play desteğiyle sıfırlatmak gerekir):
   `keytool -genkey -v -keystore kadrom-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias kadrom`
2. Android Studio → `android/` klasörünü aç → **Build → Generate Signed App Bundle** → `.jks` dosyasını seç.
   (`*.jks` ve `android/key.properties` `.gitignore`'da.)
3. Sürüm: `android/app/build.gradle` → `versionCode` (her yüklemede artır) ve `versionName`.

[Play Console](https://play.google.com/console) (tek seferlik 25 USD):

1. Uygulama oluştur: ad "Kadrom", varsayılan dil Türkçe, uygulama, ücretsiz.
2. **Uygulama içeriği**: gizlilik politikası `https://kadrom.com.tr/#/gizlilik`; reklam yok; uygulama erişimi için deneme
   hesabı; içerik derecelendirme anketi; hedef kitle 13+; **Veri güvenliği** formu (Apple'daki listeyle aynı; veriler
   aktarımda şifreli; kullanıcı hesabını uygulama içinden silebilir); **hesap silme** adresi olarak gizlilik sayfası.
3. Mağaza girişi: kısa/uzun açıklama, 512 px simge (`assets/icon-only.png` küçültülmüş), 1024×500 öne çıkan görsel, ekran görüntüleri.
4. Yeni kişisel geliştirici hesaplarında üretime çıkmadan önce **kapalı test** (en az 12 test kullanıcısı, 14 gün) zorunlu.
   Test → Kapalı test → AAB'yi yükle → test kullanıcılarını ekle.

### 7. Simge ve açılış ekranı

Kaynaklar `assets/` içinde (siyah zemin, lime forma + K, KADROM yazısı). Değiştirmek istersen:

```sh
npm i --no-save puppeteer-core && node scripts/brand-assets.mjs "$PWD"   # assets/*.png yeniden üretir
pnpm cap:assets                                                          # iOS ve Android boyutlarını üretir
```

Android bildirim simgesi `android/app/src/main/res/drawable/ic_stat_kadrom.xml` (beyaz forma silueti).

## Geliştirme ipuçları

- Yerel sunucuyu uygulamada açmak: `pnpm dev:web --host` ile Vite'ı ağa aç, sonra
  `CAP_SERVER_URL=http://<bilgisayarın-ip>:5173 pnpm cap:sync` ve uygulamayı yeniden derle. Bitince `pnpm cap:sync` ile canlıya dön.
- Simülatörde push gelmez (gerçek cihaz gerekir). Sunucunun ne göndereceği `server/notify.test.js` ve
  `server/api.test.js` içindeki bildirim testlerinde görülebilir.

## Bildirimler

Sunucu dakikada bir `server/notify.js` çalıştırır; her bildirim bir maç ve bir kişi için en fazla bir kez gider
(`notifications_sent`). Zamanı 6 saatten fazla geçmiş bildirim gönderilmez (sunucu kapalı kaldıysa toplu yağmasın).

| Tür | Ne zaman | Kime | Dokununca |
|---|---|---|---|
| `rate` | Sonuç girildikten 20 dk sonra (puanlama açık gruplarda) | Kadroda oynayan, hesabı olan ve puanlamadığı en az bir oyuncu kalan herkes | `#/g/<grup>/gecmis/<maç>`: puanlama penceresi |
| `rate_reminder` | Sonuçtan 24 saat sonra | Hâlâ puanlayacak oyuncusu olanlar | aynı |
| `result` | Başlama saatinden 100 dk sonra maç hâlâ açıksa | Grubun yöneticileri | `#/g/<grup>/mac/<maç>` |

Gecikmeler `server/notify.js`'in başında sabit. Bildirim yalnız uygulamada izin vermiş ve cihazı kayıtlı kişilere gider.
Belirteç geçersizleşirse (uygulama silinmiş) FCM'nin `UNREGISTERED`/404 yanıtıyla kayıt silinir.

## Apple inceleme kuralı 4.2 (yalnız web sitesini saran uygulamalar)

Apple, bir siteyi olduğu gibi saran uygulamaları "minimum işlevsellik" gerekçesiyle reddedebilir. Kadrom'da bunu
karşılayan yerel özellikler:

- **Yerel push bildirimleri** (maç sonrası puanlama ve sonuç hatırlatması, özel ses) ve bildirime dokununca doğrudan ilgili ekran,
- uygulama içinden **hesap silme** (Apple 5.1.1(v) bunu kayıt açılan her uygulamada zorunlu tutar),
- kamera ile selfie, paylaşım sayfası, Android geri tuşu, çentiğe uygun tam ekran, internet yokken yerel hata sayfası.

İnceleme notunda bunları say ve deneme hesabıyla bir maçın puanlama ekranına nasıl gidileceğini yaz. Reddedilirse
ilk adım genelde not ve ekran görüntülerini güçlendirmek; gerekirse ileride yerel bir özellik (ör. takvime ekleme,
widget) eklenebilir.

## Dosyalar

| Yol | Ne |
|---|---|
| `capacitor.config.ts` | Uygulama kimliği, canlı site adresi (`CAP_SERVER_URL` ile değişir), eklenti ayarları |
| `ios/App/App/AppDelegate.swift` | APNs belirtecini eklentiye ileten kod |
| `ios/App/App/App.entitlements`, `Info.plist` | Push yetkisi, arka plan bildirimi, kamera/galeri izin metinleri |
| `android/app/src/main/AndroidManifest.xml` | Bildirim izni, simgesi, rengi, varsayılan kanal |
| `src/api/native.js` | İzin, belirteç kaydı/silme, bildirime dokunma, Android kanal ve geri tuşu |
| `server/push.js` | FCM HTTP v1 gönderici (JWT imzası `node:crypto` ile) |
| `server/notify.js` | Bildirim planı (saf) ve dakikalık iş |
| `scripts/sounds.js` | Bildirim sesini iOS/Android projelerine koyar |
