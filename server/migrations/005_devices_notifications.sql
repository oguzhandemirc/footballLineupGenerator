-- Mobil uygulama: push bildirimi alacak cihazlar ve gönderilmiş bildirimler.

-- FCM kayıt belirteci (iOS'ta da FCM belirteci). Aynı cihaz başka hesapla girerse sahibi değişir.
CREATE TABLE devices (
  token        text PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform     text NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX devices_user ON devices (user_id);

-- Her bildirim türü bir maç için bir kişiye en fazla bir kez gider.
CREATE TABLE notifications_sent (
  kind     text NOT NULL,
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sent_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, match_id, user_id)
);
