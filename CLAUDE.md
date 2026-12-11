# CLAUDE.md

**Kadrom**: halı saha grupları için haftalık maç uygulaması. Davet koduyla gruba katılım, "geliyorum" bildirimi, dengeli takım kurma (kura), sürükle-bırak saha, skor/gol girişi, maç sonrası karşılıklı puanlama, geçmiş ve lig tablosu.

2024'te Claude Code öncesi yazılan sürüm (`Drag&Drop` branch'i, ölü `api.kadrom.com.tr` sunucusuna bağlıydı) Aralık 2026'da baştan yazıldı: sunucu bu repoda (`server/`), veritabanı PostgreSQL.

## Komutlar

Paket yöneticisi **pnpm**. Node ≥ 20. Yerelde PostgreSQL gerekir (Homebrew `postgresql@16`).

| İş | Komut |
|---|---|
| Kurulum | `pnpm install` |
| Veritabanı oluştur | `createdb kadrom && createdb kadrom_test` |
| Şemayı uygula | `pnpm migrate` |
| Geliştirme (API :8787 + Vite :5173) | `pnpm dev` |
| Örnek veri (API açıkken) | `node scripts/seed-demo.js` → giriş `kaptan` / `kadrom123` |
| Test (birim + uçtan uca API) | `pnpm test` |
| Lint | `pnpm lint` |
| Üretim | `pnpm build && pnpm start` (sunucu `dist/`'i de sunar) |
| Mobil projeleri güncelle / aç | `pnpm cap:sync`, `pnpm cap:ios`, `pnpm cap:android` (ayrıntı `docs/MOBIL.md`) |

Ortam değişkenleri `.env.example` içinde. `DATABASE_URL` yoksa `postgres://localhost/kadrom`; testler `TEST_DATABASE_URL` (varsayılan `kadrom_test`) kullanır ve **her çalıştırmada o veritabanının şemasını siler**.

## Yapı

```
server/
  index.js        giriş: migrate + HTTP sunucusu
  app.js          istek işleme, hata → JSON, statik dosya
  routes.js       tüm API uçları + grup görünümü (groupView)
  db.js           pg Pool, migrate(), tx()
  hub.js          canlı güncelleme: Postgres LISTEN/NOTIFY → SSE
  invites.js      davet kodu durum/süre kuralları (saf)
  stats.js        lig tablosu, maçın oyuncusu, en iyi ikili (saf)
  push.js         FCM HTTP v1 gönderici (JWT node:crypto ile; ayar yoksa kapalı)
  notify.js       maç sonrası bildirim planı (saf) + dakikalık iş
  security.js     scrypt şifre, oturum belirteci, davet kodu, hız sınırı
  validate.js     girdi doğrulama (Türkçe hata mesajları)
  migrations/     sıralı .sql dosyaları (schema_migrations tablosu izler)
src/
  api/            fetch istemcisi, AuthContext, useGroup (SSE ile canlı grup verisi), native.js (Capacitor köprüsü)
  lib/            balance.js (kura algoritması), lineup.js (diziliş/takas), share.js, format.js, teamNames.js
  components/     PlayerCard (FIFA kartı), Pitch (dnd-kit saha), match.jsx (bilet, skor, form), art.jsx (SVG sahneler), ui/
  screens/        AuthScreen, HomeScreen, InviteScreen, GroupScreen + tabs/ (Maç, Kadro, Geçmiş, Tablo, Grup)
scripts/          dev.js, migrate.js, seed-demo.js, sounds.js (bildirim sesi), brand-assets.mjs (simge kaynakları)
ios/, android/    Capacitor projeleri; assets/ simge ve açılış ekranı kaynakları
```

## İş kuralları (değiştirirken testleri de güncelle)

- **Yetki:** grup kurucusu = sahip (ayrılamaz, grubu silebilir). `admin` oyuncu/maç/kadro/davet yönetir; `member` yalnız kendi katılımını ve puanlamasını yapar.
- **Puan gizliliği:** oyuncu puanları (1-99) yalnız yöneticiye gider; `groups.show_scores` açıksa herkese. Puan gizliyken arayüz herkese aynı kartı gösterir (kart bandı puanı ele vermesin).
- **Davet kodu:** 6 karakter, karışan harfler yok (`CODE_ALPHABET`). Süre 5 dk – 90 gün, isteğe bağlı kullanım sınırı, iptal edilebilir. Zaten üye olan tekrar katılınca hak harcanmaz. Önizleme ve katılım IP başına hız sınırlı.
- **Hesapsız oyuncu ve kişisel davet:** yönetici havuza uygulamaya girmemiş biri için kayıt açar (katılım penceresinde ad yazıp mevki ve güçle "Havuza ekle, geliyor yaz": `POST /players` + `attendMatchId`). Bu kayda özel bağlantı (`POST /players/:pid/invite`, `invites.player_id`, tek kullanımlık, 30 gün; geçerli olan varsa aynısı döner) açan hesabı o kayıtla eşleştirir: geçmiş maçlar, goller, puanlar onun olur. Kişisel bağlantılar genel davet listesinde görünmez (`playerInvites`).
- **Grup = oyuncu havuzu.** Üye olmak her maça gelmek demek değil; katılım maç başına "geliyorum" ile. Bir kişi birden çok grupta olabilir; her grupta ayrı oyuncu kaydı ve ayrı puan.
- **Maç:** grupta aynı anda birden çok `open` maç olabilir (farklı günler; en fazla `MAX_OPEN_MATCHES`). Grup görünümü `matches[]` döner. Kontenjanı aşan "geliyorum"lar `responded_at` sırasıyla yedek. Takım adları/renkleri son oynanan maçtan devralınır, her hafta değiştirilebilir.
- **Düzenli maç (`schedules`, `server/schedules.js`):** "her perşembe 22:00" (İstanbul saati, sabit UTC+3). Sıradaki oturum, kuruluşta ve sunucuda 5 dakikada bir `ensureScheduled` ile açılır; saati 3 saatten fazla geçince gelecek hafta açılır. `(schedule_id, slot_at)` benzersiz: iptal edilen ya da saati elle değiştirilen hafta yeniden üretilmez. Gün/saat değişince kimsenin cevap vermediği gelecek oturum silinip yenisi açılır.
- **Fotoğraf:** selfie tarayıcıda işlenir (`src/lib/photo.js`: MediaPipe selfie segmenter ile arka plan silme, baş-omuz kırpma, ≤100 KB WebP/PNG). Sunucu türü dosya baytlarından doğrular, ≤120 KB, `photos` tablosunda (bytea) tutar. Hesabın fotoğrafı (`users.photo_id`) üye olduğu her grupta görünür; hesabı olmayan oyuncuya yönetici `players.photo_id` koyar, hesabınki öncelikli. `/api/photos/:id` oturumsuz ve kalıcı önbellekli; her yüklemede kimlik değişir, eski fotoğraf silinir.
- **Kart alt sütunları:** lig tablosundan (`/stats`): MAÇ, GOL, MVP | %GAL, ORT (arkadaş puanı ortalaması), SERİ. Orta kartta ilk iki satır.
- **Kura (`src/lib/balance.js`):** ≤22 oyuncuda tüm bölünmeler denenir (kesin en iyi), fazlasında yerel arama. Maliyet: puan farkı + kaleci dağılımı + defans/hücum dağılımı + yıldız dağılımı (std sapma farkı) + "aynı/ayrı takım" kuralı ihlali. En iyiye yakın çözümler arasından seçilir; `avoidKey` ile "Tekrar kar" aynı bölünmeyi vermez.
- **Sonuç:** gollerin toplamı takım skorunu aşamaz. Sonuç girilince maç `played` olur.
- **Puanlama:** yalnız o maçta oynayanlar, 7 gün içinde, başkasına 1-10. Kendine puan veremez (sunucu + DB `CHECK`). Arayüz yalnız ortalamayı gösterir. Maçın oyuncusu = en az 2 oy almış en yüksek ortalama.
- **Maç kuralları (`groups.self_goals`, `peer_rating`, `dynamic_score`; görünümde `settings`):** yalnız kurucu değiştirir (`PATCH /groups/:id`, kurucu olmayan yöneticiye 403); Grup sekmesinde herkes görür. `self_goals`: kadrodaki oyuncu 7 gün içinde yalnız kendi golünü yazar (`PUT /matches/:mid/my-goals`; takım toplamı skoru aşamaz, yönetici yine her şeyi düzeltir). `peer_rating` kapalıysa puanlama 409, `pendingRating` yok, puanlama arayüzü gizli. `dynamic_score` (puanlama açıkken): `players.score` yöneticinin temel puanı; güncel güç okurken `effectiveScore` ile hesaplanır (`server/stats.js`: son 8 maçta ≥2 oy alınanlar, ağırlık min(0.5, 0.1·n)). Görünümde `score` = güncel güç (kura, kart, kadro anlık puanı bunu kullanır), `baseScore` yalnız yöneticiye.
- **Oyuncu silme = arşivleme:** geçmiş maçlarda adı kalır.
- **Mobil uygulama (`docs/MOBIL.md`):** Capacitor 8, `tr.com.kadrom.app`; uygulama canlı siteyi yükler (`server.url`, geliştirmede `CAP_SERVER_URL`), arayüz düzeltmesi mağaza beklemez. Yerel kod yalnız `src/api/native.js` içinde ve yalnız `Capacitor.isNativePlatform()` iken çalışır; eklentiler `registerPlugin` ile adıyla alınır (firebase JS SDK web paketine girmesin). `ios/`, `android/` Firebase dosyaları olmadan da derlenir. Yerel değişiklikten sonra `pnpm cap:sync`.
- **Push (`server/push.js`, `server/notify.js`):** FCM HTTP v1, hizmet hesabı `FCM_SERVICE_ACCOUNT_B64`; yoksa gönderim kapalı (uyarı yazar, gerisi çalışır). Cihazlar `devices` (`POST/DELETE /api/me/devices`; çıkışta istemci siler, `UNREGISTERED`/404'te sunucu siler). Dakikada bir `runNotifications`: `rate` (sonuçtan 20 dk sonra), `rate_reminder` (24 saat), `result` (başlamadan 100 dk sonra hâlâ açık maç, yöneticilere); `notifications_sent` ile her biri bir kez, 6 saatten geç kalan gönderilmez. Kime gideceği saf `planNotifications`. Bildirim `data.path` hash yolunu taşır (`/g/<grup>/gecmis/<maç>` maç penceresini açar). Ses `kadrom_whistle` (iOS `.caf`, Android kanal `kadrom_mac`; `scripts/sounds.js`).
- **Hesap silme (`DELETE /api/me`, şifreyle):** kurduğu gruplar en eski yöneticiye (yoksa en eski üyeye) devredilir, üye yoksa grup silinir; açtığı davetler yeni kurucuya geçer; oyuncu kayıtları hesapsız oyuncu olarak kalır; oturum, cihaz, fotoğraf silinir. Yanlış şifre 403 (401 istemciyi çıkışa atar). Gizlilik sayfası oturumsuz `#/gizlilik`.
- **Kullanıcı içeriği (App Store 1.2):** üye, kendisi dışındaki kartı şikâyet eder (`reports`, aynı kişi+oyuncu 24 saatte bir, günde 20; `resolved_at` elle) ve hesabı bağlı oyuncuyu engeller (`user_blocks`; engelleyene o kişinin fotoğraf kimliği gönderilmez, ad görünür). Şikâyet ve engel `hub.bump` yapmaz (başkasına sızmasın). Ad alanları `server/profanity.js` süzgecinden geçer (tam kelime, Türkçe küçük harf). Oturumsuz `#/kosullar` sıfır tolerans koşulları; kayıt formu onları kabul ettirir. İletişim: destek@kadrom.com.tr.

## Kodlama kuralları

- Arayüz metinleri Türkçe, cümle düzeninde; hata mesajları ne olduğunu ve ne yapılacağını söyler.
- Görsel dil: siyah zemin (`ink-*`), lime vurgu (`lime-400`), Barlow Condensed büyük başlıklar (`.display-xl`, `.display-kicker`), hap düğmeler. Renkler `tailwind.config.js` içinde; yeni renk uydurma.
- Oyuncular sahada FIFA kartı (`src/assets/*.webp`, puan bandına göre; pembe = maçın oyuncusu). Kulüp logosu kullanılmaz, takım rozeti yelek rengidir.
- `src/lib` dosyaları hem tarayıcıda hem Node'da (seed betiği) çalışır: yerel importlarda `.js` uzantısını yaz.
- Hook'ları döngüde çağırma; her sürüklenebilir/bırakılabilir öğe kendi bileşeni (`Pitch.jsx` → `Slot`).
- Her mutasyon `routes.js` içinde `mutate()` ile yapılır: işlem + `hub.bump()` (sürüm artışı ve NOTIFY) + güncel görünüm döner.
- Şema değişikliği = yeni `server/migrations/00N_*.sql`; eskiyi düzenleme.
- Commit mesajları İngilizce, conventional commit.
- Bash içinde heredoc ile betik yazma; Write aracıyla dosyaya yaz, tek satırla çalıştır.

## Değişiklikten sonra doğrulama

1. `pnpm lint` ve `pnpm test` temiz olmalı.
2. `pnpm build`.
3. Arayüz değiştiyse `pnpm dev` + `node scripts/seed-demo.js` ile telefon genişliğinde (390 px) ve masaüstünde bak; sahada dokunarak takas ve sürükle-bırakı dene, üye hesabıyla (`emre` / `kadrom123`) puanların gizli olduğunu kontrol et.
