import { useEffect, useState } from 'react';

// Basit hash yönlendirme: sunucu tarafında yönlendirme ayarı gerektirmez,
// WhatsApp'tan açılan davet bağlantıları her ortamda çalışır.
//   #/                 gruplarım
//   #/davet/K7MQ2P     davet
//   #/g/<id>/<sekme>   grup
//   #/g/<id>/gecmis/<maç>  maç ayrıntısı (puanlama bildirimi açar)
//   #/g/<id>/mac/<maç>     "sonucu gir" bildirimi; Maç sekmesinde o maç seçili açılır
//   #/gizlilik         gizlilik politikası (oturumsuz)
//   #/kosullar         kullanım koşulları (oturumsuz)

function parse() {
  const parts = window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'davet' && parts[1]) return { name: 'invite', code: parts[1] };
  if (parts[0] === 'g' && parts[1]) {
    return { name: 'group', groupId: parts[1], tab: parts[2] ?? 'mac', item: parts[3] ?? null };
  }
  if (parts[0] === 'gizlilik') return { name: 'privacy' };
  if (parts[0] === 'kosullar') return { name: 'terms' };
  return { name: 'home' };
}

export function navigate(path) {
  window.location.hash = path;
}

export function useHashRoute() {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
