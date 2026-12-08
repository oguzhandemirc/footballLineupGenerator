import { badRequest } from './http.js';

// İstemci fotoğrafı zaten küçültüp (≈240×300 webp) gönderir; bu sınır kötüye kullanıma karşı.
export const MAX_PHOTO_BYTES = 120 * 1024;

const SIGNATURES = [
  { mime: 'image/webp', test: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
  { mime: 'image/png', test: (b) => b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG' },
  { mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
];

/**
 * "data:image/webp;base64,..." → { mime, data }. Türü başlığa değil dosyanın ilk baytlarına bakarak belirler.
 */
export function parsePhoto(value) {
  const m = /^data:image\/[a-z]+;base64,([A-Za-z0-9+/=]+)$/.exec(String(value ?? ''));
  if (!m) throw badRequest('Fotoğraf okunamadı. Başka bir fotoğraf dene.');
  const data = Buffer.from(m[1], 'base64');
  if (data.length < 64) throw badRequest('Fotoğraf okunamadı. Başka bir fotoğraf dene.');
  if (data.length > MAX_PHOTO_BYTES) throw badRequest('Fotoğraf çok büyük. Uygulama küçültemediyse başka bir fotoğraf dene.');
  const kind = SIGNATURES.find((s) => s.test(data));
  if (!kind) throw badRequest('Yalnız WebP, PNG ya da JPEG fotoğraf yüklenebilir.');
  return { mime: kind.mime, data };
}
