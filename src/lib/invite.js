export function normalizeCode(input) {
  return String(input ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function inviteLink(code) {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/davet/${code}`;
}

// Davet süresi seçenekleri (dakika).
export const TTL_PRESETS = [
  { label: '1 saat', minutes: 60 },
  { label: '6 saat', minutes: 360 },
  { label: '1 gün', minutes: 1440 },
  { label: '3 gün', minutes: 4320 },
  { label: '1 hafta', minutes: 10080 },
  { label: '30 gün', minutes: 43200 },
];

export const USE_PRESETS = [
  { label: 'Sınırsız', value: null },
  { label: '1 kişi', value: 1 },
  { label: '5 kişi', value: 5 },
  { label: '10 kişi', value: 10 },
  { label: '20 kişi', value: 20 },
];
