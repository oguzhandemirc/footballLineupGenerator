// Davet kodu kuralları. Saf fonksiyonlar: test edilebilir, veritabanından bağımsız.

export const MIN_TTL_MS = 5 * 60 * 1000; // 5 dakika
export const MAX_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 gün
export const MAX_USES_LIMIT = 500;

/**
 * Davetin şu anki durumu.
 * @returns {'active'|'expired'|'revoked'|'used_up'}
 */
export function inviteStatus(invite, now = Date.now()) {
  if (invite.revoked_at) return 'revoked';
  if (invite.expires_at <= now) return 'expired';
  if (invite.max_uses != null && invite.uses >= invite.max_uses) return 'used_up';
  return 'active';
}

export const STATUS_MESSAGES = {
  expired: 'Bu davet kodunun süresi dolmuş. Grup yöneticisinden yeni kod iste.',
  revoked: 'Bu davet kodu iptal edilmiş. Grup yöneticisinden yeni kod iste.',
  used_up: 'Bu davet kodunun kullanım hakkı dolmuş. Grup yöneticisinden yeni kod iste.',
  not_found: 'Bu davet kodu bulunamadı. Kodu kontrol edip tekrar dene.',
  claimed: 'Bu oyuncu kaydı zaten bir hesaba bağlı. Grup yöneticisinden yeni bağlantı iste.',
};

/** Oyuncuya özel davetin geçerlilik süresi. */
export const PLAYER_INVITE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Yönetici girdisini doğrular. Süre ya `ttlMinutes` ya da kesin `expiresAt` (ms) olarak gelir.
 * @returns {{ ok: true, expiresAt: number, maxUses: number|null } | { ok: false, error: string }}
 */
export function parseInviteRequest(body, now = Date.now()) {
  let expiresAt;
  if (body?.expiresAt != null) {
    expiresAt = Number(body.expiresAt);
  } else if (body?.ttlMinutes != null) {
    expiresAt = now + Number(body.ttlMinutes) * 60 * 1000;
  } else {
    return { ok: false, error: 'Davetin ne zaman sona ereceğini seç.' };
  }
  if (!Number.isFinite(expiresAt)) return { ok: false, error: 'Geçerli bir bitiş zamanı seç.' };
  if (expiresAt - now < MIN_TTL_MS) return { ok: false, error: 'Davet en az 5 dakika geçerli olmalı.' };
  if (expiresAt - now > MAX_TTL_MS) return { ok: false, error: 'Davet en fazla 90 gün geçerli olabilir.' };

  let maxUses = null;
  if (body?.maxUses != null && body.maxUses !== '') {
    maxUses = Number(body.maxUses);
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > MAX_USES_LIMIT) {
      return { ok: false, error: `Kullanım sınırı 1 ile ${MAX_USES_LIMIT} arasında olmalı.` };
    }
  }
  return { ok: true, expiresAt: Math.round(expiresAt), maxUses };
}
