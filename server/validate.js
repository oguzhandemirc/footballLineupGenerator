import { badRequest } from './http.js';
import { isProfane } from './profanity.js';

export const ROLE_IDS = ['kaleci', 'defans', 'hucum', 'her'];
export const COLOR_IDS = ['turuncu', 'beyaz', 'sari', 'mavi', 'kirmizi', 'siyah'];
export const ROW_IDS = ['gk', 'def', 'att'];
export const RATING_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function text(value, { field, min = 1, max = 40 }) {
  const v = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (v.length < min) throw badRequest(`${field} boş olamaz.`);
  if (v.length > max) throw badRequest(`${field} en fazla ${max} karakter olabilir.`);
  return v;
}

export function optionalText(value, { field, max = 60 }) {
  if (value == null) return '';
  return text(value, { field, min: 0, max });
}

export const NAME_NOT_ALLOWED = 'Bu ad uygun değil. Başka bir ad yaz.';

/** Text other people see (display, player, group, team names): also passes the profanity filter. */
export function publicName(value, opts) {
  const v = text(value, opts);
  if (isProfane(v)) throw badRequest(NAME_NOT_ALLOWED);
  return v;
}

export function optionalPublicName(value, opts) {
  const v = optionalText(value, opts);
  if (v && isProfane(v)) throw badRequest(NAME_NOT_ALLOWED);
  return v;
}

export function int(value, { field, min, max }) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw badRequest(`${field} ${min} ile ${max} arasında bir tam sayı olmalı.`);
  }
  return n;
}

export function oneOf(value, list, field) {
  if (!list.includes(value)) throw badRequest(`${field} geçersiz.`);
  return value;
}

export function username(value) {
  const v = String(value ?? '').trim();
  if (!/^[a-zA-Z0-9_.]{3,24}$/.test(v)) {
    throw badRequest('Kullanıcı adı 3-24 karakter olmalı; harf, rakam, nokta ve alt çizgi kullanabilirsin.');
  }
  if (isProfane(v)) throw badRequest(NAME_NOT_ALLOWED);
  return v;
}

export function password(value) {
  const v = String(value ?? '');
  if (v.length < 6) throw badRequest('Şifre en az 6 karakter olmalı.');
  if (v.length > 200) throw badRequest('Şifre çok uzun.');
  return v;
}

export function optionalDate(value, field) {
  if (value == null || value === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw badRequest(`${field} geçerli bir tarih değil.`);
  return d;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function uuid(value, field = 'Kimlik') {
  if (!UUID.test(String(value))) throw badRequest(`${field} geçersiz.`);
  return String(value);
}
export const isUuid = (v) => UUID.test(String(v));
