-- Oyuncu fotoğrafları, bir grupta birden çok açık maç, haftalık tekrarlanan maçlar.

-- Fotoğraflar küçük (≈10-30 KB webp) olduğu için veritabanında tutulur; yedeğe de girer.
CREATE TABLE photos (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mime       text NOT NULL CHECK (mime IN ('image/webp', 'image/png', 'image/jpeg')),
  data       bytea NOT NULL CHECK (octet_length(data) <= 150000),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Hesabın selfiesi: üye olduğu her grupta kartında görünür.
ALTER TABLE users ADD COLUMN photo_id uuid REFERENCES photos(id) ON DELETE SET NULL;
-- Hesabı olmayan oyuncu için yöneticinin yüklediği fotoğraf. Hesabın fotoğrafı varsa o öncelikli.
ALTER TABLE players ADD COLUMN photo_id uuid REFERENCES photos(id) ON DELETE SET NULL;

-- Grup bir oyuncu havuzu; farklı günlerde birden çok maç açık olabilir.
DROP INDEX matches_one_open;
CREATE INDEX matches_open ON matches (group_id, starts_at) WHERE status = 'open';

-- "Her perşembe 22:00" gibi düzenli maç. Saat İstanbul saatine göre.
CREATE TABLE schedules (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id   uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  weekday    smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6), -- 0 = pazar (JS getDay)
  minute     smallint NOT NULL CHECK (minute BETWEEN 0 AND 1439), -- gün içindeki dakika
  place      text NOT NULL DEFAULT '',
  capacity   smallint NOT NULL DEFAULT 14 CHECK (capacity BETWEEN 4 AND 30),
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX schedules_group ON schedules (group_id);

-- Düzenli maçtan üretilen her hafta bir kez oluşur. slot_at üretildiği andaki zamandır;
-- yönetici maçın saatini sonradan değiştirse de aynı hafta yeniden üretilmez.
ALTER TABLE matches ADD COLUMN schedule_id uuid REFERENCES schedules(id) ON DELETE SET NULL;
ALTER TABLE matches ADD COLUMN slot_at timestamptz;
CREATE UNIQUE INDEX matches_schedule_slot ON matches (schedule_id, slot_at) WHERE schedule_id IS NOT NULL;
