const TZ_OPTS = { timeZone: 'Europe/Istanbul' };

export function fmtTime(ms) {
  if (!ms) return '--:--';
  return new Date(ms).toLocaleTimeString('tr-TR', { ...TZ_OPTS, hour: '2-digit', minute: '2-digit' });
}

export function fmtDay(ms) {
  if (!ms) return 'Tarih belirlenmedi';
  return new Date(ms).toLocaleDateString('tr-TR', { ...TZ_OPTS, day: 'numeric', month: 'long' });
}

export function fmtWeekday(ms) {
  if (!ms) return '';
  return new Date(ms).toLocaleDateString('tr-TR', { ...TZ_OPTS, weekday: 'long' });
}

export function fmtDateShort(ms) {
  if (!ms) return '';
  return new Date(ms).toLocaleDateString('tr-TR', { ...TZ_OPTS, day: '2-digit', month: 'short' });
}

/** "3 gün 4 saat", "45 dk", "süresi doldu" */
export function fmtRemaining(ms, now = Date.now()) {
  const diff = ms - now;
  if (diff <= 0) return 'süresi doldu';
  const min = Math.floor(diff / 60000);
  const days = Math.floor(min / 1440);
  const hours = Math.floor((min % 1440) / 60);
  const mins = min % 60;
  if (days > 0) return hours ? `${days} gün ${hours} saat` : `${days} gün`;
  if (hours > 0) return mins ? `${hours} saat ${mins} dk` : `${hours} saat`;
  return `${Math.max(1, mins)} dk`;
}

/** Maça kalan süre: "Yarın 21:00", "Bugün 21:00", "Cuma 21:00", "12 Aralık 21:00" */
export function fmtKickoff(ms, now = Date.now()) {
  if (!ms) return 'Zaman belirlenmedi';
  const dayKey = (t) => new Date(t).toLocaleDateString('tr-TR', TZ_OPTS);
  const time = fmtTime(ms);
  if (dayKey(ms) === dayKey(now)) return `Bugün ${time}`;
  if (dayKey(ms) === dayKey(now + 86400000)) return `Yarın ${time}`;
  if (ms - now > 0 && ms - now < 6 * 86400000) {
    const wd = fmtWeekday(ms);
    return `${wd.charAt(0).toLocaleUpperCase('tr-TR')}${wd.slice(1)} ${time}`;
  }
  return `${fmtDay(ms)} ${time}`;
}

/** datetime-local input değeri ↔ ms (tarayıcının yerel saatine göre) */
export function toLocalInput(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(value) {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

export function formatCode(code) {
  return code && code.length === 6 ? `${code.slice(0, 3)}-${code.slice(3)}` : code;
}

export const WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

export const capitalize = (s) => (s ? `${s.charAt(0).toLocaleUpperCase('tr-TR')}${s.slice(1)}` : s);

/** Gün içindeki dakika → "22:00" */
export function fmtMinute(minute) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
}

/** "22:00" → 1320 */
export function parseMinute(value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value ?? ''));
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** "Her perşembe 22:00" */
export const fmtSchedule = (s) => `Her ${WEEKDAYS[s.weekday].toLocaleLowerCase('tr-TR')} ${fmtMinute(s.minute)}`;

export const fmtNum = (n, digits = 1) =>
  n == null ? '–' : n.toLocaleString('tr-TR', { maximumFractionDigits: digits });
