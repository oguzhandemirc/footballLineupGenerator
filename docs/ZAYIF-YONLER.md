# Zayıf yönler ve sıradaki işler

Güncelleme: 8 Aralık 2026, v2 yeniden yazımı sonrası.

## v1'den (2024, `Drag&Drop` branch) kapatılanlar

| Eski sorun | Durum |
|---|---|
| Sunucu (`api.kadrom.com.tr`) kapanmış, kodu repoda yok; uygulama hiç çalışmıyordu | Sunucu bu repoda (`server/`), PostgreSQL |
| Takımlar arası sürüklemede veri bozuluyordu | Tek kadro durumu, takım bilgisi her yuvada; birim testli `swapSlots` |
| Mobilde sürükle-bırak yoktu (HTML5Backend) | dnd-kit (fare + dokunmatik) ve "iki karta dokun" takası |
| Hook kuralı ihlali (`useDrop` döngüde) | Her yuva kendi bileşeni |
| Dizilim 7 kişiye ve veri sırasına bağlıydı | Kişi sayısından diziliş, mevkiye göre yerleşim |
| Dengeleme algoritması yoktu (sunucuyla kayboldu) | Kesin çözümlü kura, kurallar, yıldız dağılımı; 10 birim testi |
| Oyuncu girişi, kalıcılık, paylaşım yoktu | Hepsi var (PostgreSQL, WhatsApp metni) |
| Lint 17 hata, test yok | Lint temiz, 37 test |

## Bilinen eksikler (öncelik sırasıyla)

1. **Şifre sıfırlama yok.** E-posta/telefon toplanmıyor; unutan kullanıcı yeni hesap açmak zorunda. Öneri: yöneticinin üyeye tek kullanımlık "giriş kodu" üretmesi.
2. **Hatırlatma bildirimi yok.** "Maç yarın, hâlâ 3 kişi eksik" gibi push bildirimleri bağlılığı en çok artıracak özellik. PWA (manifest + service worker + Web Push) gerekir.
3. ~~**Tekrarlayan maç yok.**~~ Aralık 2026: düzenli maç (`schedules`) eklendi, grupta birden çok açık maç olabiliyor. Kalan: düzenli maçın oturumunu açmadan önce gruba bildirim (push yok).
4. **Gerçek telefonda dokunmatik sürükleme denenmedi.** Fare ile sürükleme ve dokunarak takas tarayıcıda otomatik testle doğrulandı; dokunmatik sürükleme dnd-kit TouchSensor'a güveniyor.
5. **Puanlamanın kuraya etkisi yok.** Oyuncuların birbirine verdiği puanlar yalnız tabloda; yöneticinin belirlediği kura puanı otomatik güncellenmiyor. Öneri: "topluluk puanına göre öner" düğmesi.
6. **Aynı anda iki yönetici kadroyu düzenlerse** son yazan kazanır (canlı güncelleme diğerine hemen yansır ama çakışma uyarısı yok).
7. **Hız sınırı bellek içi.** Birden çok sunucu kopyasında paylaşılmaz; tek kopya için yeterli.
8. **Saat dilimi sabit** (`Europe/Istanbul`) gösterim için.
9. **Dağıtım ayarı yok** (Dockerfile, CI). `pnpm build && pnpm start` tek süreçte çalışır.
