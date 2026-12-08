# Kadrom

Halı saha grubun için haftalık maç uygulaması.

- **Davet koduyla grup:** Yönetici süresini (1 saat … 30 gün ya da istediği tarih) ve kullanım sınırını seçtiği bir kod oluşturur, WhatsApp'a gönderir. Kod iptal edilebilir.
- **Bu haftanın maçı:** Tarih, saha ve kontenjan. Herkes "geliyorum" ya da "gelemiyorum" der; kontenjanı aşanlar yedeğe düşer.
- **Kura:** Gelenlerden en dengeli iki takım kurulur. Puan, kaleci, defans/hücum ve yıldız dağılımı ile "bu ikisi aynı/ayrı takımda olsun" kuralları hesaba katılır. 22 kişiye kadar tüm olasılıklar denenir.
- **Saha:** Oyuncular FIFA kartı olarak dizilir. Sürükle-bırak ya da iki karta dokunarak yer değiştirilir; mevkisi dışında oynayan işaretlenir.
- **Her hafta yeni takım adı**, yelek rengi ve zarla rastgele isim önerisi.
- **Sonuç ve geçmiş:** Skor, golcüler, her maçın kadrosu.
- **Karşılıklı puanlama:** Oynayanlar maçtan sonra 7 gün boyunca birbirine 1–10 puan verir (kendine veremez). Puanlar anonim; maçın oyuncusu buradan seçilir.
- **Lig tablosu:** Galibiyet puanı, gol krallığı, en çok maçın oyuncusu, katılım serisi, son 5 maç formu, en iyi ikili.
- **Canlı:** Biri "geliyorum" dediğinde ya da kura çekildiğinde açık olan herkesin ekranı anında güncellenir.

## Çalıştırma

Gerekenler: Node 20+, pnpm, PostgreSQL 14+.

```bash
pnpm install
createdb kadrom && createdb kadrom_test
pnpm migrate
pnpm dev                     # API http://localhost:8787, arayüz http://localhost:5173
node scripts/seed-demo.js    # isteğe bağlı örnek veri: kaptan / kadrom123
```

Üretim: `pnpm build && DATABASE_URL=postgres://... pnpm start` (tek süreç hem API'yi hem arayüzü sunar).

Test: `pnpm test` (birim testleri + gerçek PostgreSQL üzerinde uçtan uca API testleri).
