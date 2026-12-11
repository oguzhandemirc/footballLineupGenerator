import { CONTACT_EMAIL } from '../lib/constants';
import { LegalPage } from './PrivacyScreen';

// Kullanım koşulları (EULA). App Store kuralı 1.2: uygunsuz içeriğe sıfır tolerans, şikâyet ve
// engelleme yolu, 24 saat içinde inceleme. Adres: https://kadrom.com.tr/#/kosullar
const UPDATED = '11 Aralık 2026';

const SECTIONS = [
  {
    title: 'Kabul',
    body: [
      'Kadrom\'a hesap açarak ya da uygulamayı kullanarak bu koşulları ve Gizlilik politikasını kabul etmiş olursun. Kabul etmiyorsan uygulamayı kullanma. Kadrom 13 yaşından küçükler için tasarlanmadı.',
    ],
  },
  {
    title: 'Uygunsuz içeriğe sıfır tolerans',
    body: [
      'Kadrom\'da kullanıcıların yüklediği fotoğraflar, yazdığı adlar ve verdiği puanlar grup üyelerine görünür. Uygunsuz, saldırgan ya da taciz içeren içeriğe ve kötü niyetli kullanıcılara hiç tolerans göstermeyiz. Aşağıdakiler yasaktır:',
    ],
    list: [
      'Çıplaklık, cinsel içerik, şiddet ya da başkasına ait (izinsiz) fotoğraf yüklemek.',
      'Küfür, hakaret, nefret söylemi, ayrımcılık ya da tehdit içeren kullanıcı adı, görünen ad, oyuncu, grup veya takım adı kullanmak.',
      'Başka birini taciz etmek, aşağılamak, kendini başkası gibi göstermek.',
      'Yasa dışı içerik paylaşmak ya da uygulamayı kötüye kullanmak (spam, otomatik hesap, saldırı).',
    ],
  },
  {
    title: 'Şikâyet ve engelleme',
    list: [
      'Uygunsuz bir fotoğraf, ad ya da davranış görürsen Kadro sekmesinde o oyuncunun kartına dokunup "Şikâyet et" ile bildir. Şikâyet edilen kişiye kimin şikâyet ettiği söylenmez.',
      'Bir kişiyi "Engelle" ile engellediğinde onun fotoğrafını artık hiçbir grupta görmezsin. Engeli istediğin an kaldırabilirsin.',
      'Şikâyetler 24 saat içinde incelenir. Kuralları çiğneyen içerik kaldırılır; bunu yapan hesap uyarılmadan kapatılabilir.',
      `Acil durumlar ve diğer bildirimler için ${CONTACT_EMAIL} adresine yazabilirsin.`,
    ],
  },
  {
    title: 'Hesabın ve içeriğin',
    list: [
      'Hesabının güvenliğinden ve hesabınla yapılanlardan sen sorumlusun.',
      'Yüklediğin fotoğrafın ve yazdığın adların sana ait olduğunu ya da kullanma hakkın olduğunu kabul edersin. Bu içerikleri yalnız uygulamanın çalışması için (grup üyelerine göstermek) kullanırız.',
      'Hesabını istediğin an uygulamadaki "Hesabımı sil" ile silebilirsin.',
    ],
  },
  {
    title: 'Hizmet',
    body: [
      'Kadrom olduğu gibi sunulur; kesintisiz ya da hatasız çalışacağını garanti etmeyiz. Maçın kendisi, sahadaki olaylar ve grup içi anlaşmalar kullanıcıların sorumluluğundadır. Bu koşulları gerektiğinde güncelleyebiliriz; önemli değişiklikleri uygulamada duyururuz.',
      'iPhone uygulaması için Apple\'ın standart son kullanıcı lisans sözleşmesi (EULA) da geçerlidir; bu koşullar onunla birlikte uygulanır.',
    ],
  },
];

export function TermsScreen() {
  return (
    <LegalPage
      title="Kullanım koşulları"
      updated={UPDATED}
      sections={SECTIONS}
      contactLead="Şikâyet, soru ve istekler için:"
    />
  );
}
