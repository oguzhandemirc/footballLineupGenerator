export const ROLES = [
  { id: 'kaleci', label: 'Kaleci', short: 'KL' },
  { id: 'defans', label: 'Defans', short: 'DF' },
  { id: 'hucum', label: 'Hücum', short: 'HÜ' },
  { id: 'her', label: 'Her yer', short: 'HY' },
];

export const ROLE_BY_ID = Object.fromEntries(ROLES.map((r) => [r.id, r]));

export const ROWS = ['gk', 'def', 'att'];

export const ROW_LABELS = { gk: 'Kaleci', def: 'Defans', att: 'Hücum' };

// Halı sahada takımlar yelek giyer; renkler bu yeleklerden.
export const BIB_COLORS = [
  { id: 'turuncu', label: 'Turuncu', hex: '#FF8A1F', ink: '#2A1400', emoji: '🟠' },
  { id: 'beyaz', label: 'Beyaz', hex: '#F4F6F2', ink: '#14301F', emoji: '⚪' },
  { id: 'sari', label: 'Sarı', hex: '#F2D417', ink: '#2B2500', emoji: '🟡' },
  { id: 'mavi', label: 'Mavi', hex: '#3D7DFF', ink: '#FFFFFF', emoji: '🔵' },
  { id: 'kirmizi', label: 'Kırmızı', hex: '#E5383B', ink: '#FFFFFF', emoji: '🔴' },
  { id: 'siyah', label: 'Siyah', hex: '#26292B', ink: '#FFFFFF', emoji: '⚫' },
];

export const BIB_BY_ID = Object.fromEntries(BIB_COLORS.map((c) => [c.id, c]));

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 24;
export const MIN_SCORE = 1;
export const MAX_SCORE = 99;

// Destek kutusu: gizlilik, kullanım koşulları ve uygulama içi iletişim bağlantıları.
export const CONTACT_EMAIL = 'destek@kadrom.com.tr';
