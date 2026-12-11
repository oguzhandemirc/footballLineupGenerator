import { IconButton } from '../components/ui';
import { navigate } from '../hooks/useHashRoute';
import { CONTACT_EMAIL } from '../lib/constants';

// App Store ve Google Play bu sayfanın adresini ister: https://kadrom.com.tr/#/gizlilik
// İletişim adresi gerçekten okunan bir kutu olmalı (docs/MOBIL.md).
const UPDATED = '11 Aralık 2026';

const SECTIONS = [
  {
    title: 'Kısaca',
    body: [
      'Kadrom, halı saha grubunun haftalık maçını düzenlemek için var. Yalnız bu iş için gereken bilgileri tutarız. Reklam göstermeyiz, bilgilerini kimseye satmayız, reklam ya da analiz takibi yapmayız.',
    ],
  },
  {
    title: 'Hangi bilgileri tutuyoruz',
    list: [
      'Hesap: kullanıcı adın, görünen adın ve şifren. Şifreni düz metin olarak değil, geri çevrilemeyen bir özet (scrypt) olarak saklarız.',
      'Fotoğraf: oyuncu kartına koyduğun selfie. Arka plan telefonunda silinir; sunucuya yalnız kırpılmış küçük görsel gelir. İstediğin an kaldırabilirsin.',
      'Grup ve maç bilgileri: üye olduğun gruplar, oyuncu kaydın (ad, mevki, yöneticinin verdiği güç puanı), maçlara katılım cevapların, kadrolar, skorlar, goller ve maç sonrası verdiğin/aldığın puanlar.',
      'Bildirim belirteci: mobil uygulamada bildirime izin verirsen telefonuna bildirim gönderebilmek için cihaz belirteci (Firebase Cloud Messaging) ve platform (iOS/Android).',
      'Oturum: giriş yaptığında oluşan oturum anahtarının özeti ve süresi.',
      'Şikâyet ve engelleme: bir oyuncuyu şikâyet edersen nedeni, yazdığın not ve kimin kimi şikâyet ettiği; birini engellersen bu tercih. Şikâyet edilen kişiye kimin şikâyet ettiği söylenmez.',
    ],
  },
  {
    title: 'Ne için kullanıyoruz',
    list: [
      'Grubunu, maçlarını, kadroyu, lig tablosunu ve oyuncu kartlarını göstermek.',
      'Maç sonrası "takım arkadaşlarını puanla" ve yöneticilere "sonucu gir" hatırlatması göndermek.',
      'Kötüye kullanımı önlemek: giriş ve davet denemeleri IP adresine göre kısa süreli sınırlanır; IP adresi kaydedilmez.',
    ],
  },
  {
    title: 'Kimler görür',
    list: [
      'Görünen adını, fotoğrafını ve maç bilgilerini yalnız aynı gruptaki üyeler görür.',
      'Oyuncu güç puanlarını grup yöneticileri görür; grup ayarı açıksa tüm üyeler.',
      'Tek tek verdiğin puanlar kimseye gösterilmez; yalnız ortalamalar görünür.',
    ],
  },
  {
    title: 'Hizmet sağlayıcılar',
    list: [
      'Bilgiler kendi sunucumuzdaki veritabanında tutulur. Site trafiği Cloudflare üzerinden geçer.',
      'Bildirimler Google Firebase Cloud Messaging ile (iPhone\'da Apple Push Notification hizmeti aracılığıyla) iletilir; bildirim metni ve cihaz belirteci bu hizmetlerden geçer.',
    ],
  },
  {
    title: 'Hesabını silme',
    body: [
      'Uygulamada Gruplarım ekranının altındaki ya da grubun Grup sekmesindeki "Hesabımı sil" ile şifreni yazıp hesabını kalıcı olarak silebilirsin. Hesabın, oturumların, bildirim belirteçlerin ve fotoğrafın hemen silinir.',
      'Kurduğun grupta başka üye varsa grup en eski yöneticiye (yoksa en eski üyeye) devredilir; başka üye yoksa grup da silinir. Gruplardaki oyuncu kaydın, maç geçmişi bozulmasın diye hesapsız oyuncu olarak kalır; adının o kayıttan da kalkmasını istersen grup yöneticisinden oyuncuyu silmesini iste ya da bize yaz.',
      'Hesabın açık kaldıkça bilgilerin tutulur. Görünen adını ve fotoğrafını istediğin an değiştirebilir, gruplardan ayrılabilirsin.',
    ],
  },
  {
    title: 'Hakların',
    body: [
      '6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında hakkında hangi bilgilerin tutulduğunu öğrenme, düzeltilmesini ya da silinmesini isteme hakkın var. Kadrom 13 yaşından küçükler için tasarlanmadı.',
    ],
  },
];

export function PrivacyScreen() {
  return (
    <LegalPage
      title="Gizlilik politikası"
      updated={UPDATED}
      sections={SECTIONS}
      contactLead="Sorun, istek ve silme talepleri için:"
    />
  );
}

/** Oturumsuz açılan metin sayfası düzeni (gizlilik, kullanım koşulları). */
export function LegalPage({ title, updated, sections, contactLead }) {
  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-4 pb-16 pt-safe sm:px-6">
      <IconButton
        icon="back"
        label="Geri"
        onClick={() => (window.history.length > 1 ? window.history.back() : navigate('/'))}
      />
      <div className="mt-8">
        <p className="display-kicker">Kadrom</p>
        <h1 className="display-lg">{title}</h1>
        <p className="mt-3 text-sm text-ink-400">Son güncelleme: {updated}</p>
      </div>

      <div className="mt-8 space-y-8 text-ink-200">
        {sections.map((s) => (
          <section key={s.title}>
            <h2 className="font-display text-2xl font-bold uppercase leading-none text-ink-100">{s.title}</h2>
            {s.body?.map((p) => (
              <p key={p} className="mt-3 leading-relaxed">
                {p}
              </p>
            ))}
            {s.list && (
              <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed marker:text-lime-400">
                {s.list.map((li) => (
                  <li key={li}>{li}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
        <section>
          <h2 className="font-display text-2xl font-bold uppercase leading-none text-ink-100">İletişim</h2>
          <p className="mt-3 leading-relaxed">
            {contactLead}{' '}
            <a className="text-lime-400 underline underline-offset-4" href={`mailto:${CONTACT_EMAIL}`}>
              {CONTACT_EMAIL}
            </a>
          </p>
        </section>
      </div>
    </div>
  );
}
