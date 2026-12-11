-- App Store kuralı 1.2 (kullanıcı içeriği): oyuncu şikâyeti ve kullanıcı engelleme.

-- Bir üyenin gruptaki bir oyuncu kartını (fotoğraf, ad, davranış) şikâyeti. 24 saat içinde elle incelenir;
-- çözülünce resolved_at yazılır. Şikâyet eden hesabını silse de kayıt kalır.
CREATE TABLE reports (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id         uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  player_id        uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  -- Şikâyet anında oyuncu kaydına bağlı hesap (varsa); kayıt sonradan başkasına geçse de kimin şikâyet edildiği bilinsin.
  reported_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reporter_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reason           text NOT NULL CHECK (reason IN ('photo', 'name', 'abuse', 'other')),
  note             text NOT NULL DEFAULT '',
  created_at       timestamptz NOT NULL DEFAULT now(),
  resolved_at      timestamptz
);
CREATE INDEX reports_open ON reports (created_at) WHERE resolved_at IS NULL;
CREATE INDEX reports_reporter ON reports (reporter_user_id, created_at);

-- Engelleyen, engellediği kişinin fotoğrafını hiçbir grupta görmez.
CREATE TABLE user_blocks (
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, blocked_user_id),
  CHECK (user_id <> blocked_user_id)
);
