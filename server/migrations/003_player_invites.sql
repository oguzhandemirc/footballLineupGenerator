-- Oyuncuya özel davet: yöneticinin havuza eklediği (hesabı olmayan) oyuncu kaydına bağlı bağlantı.
-- Bağlantıyla katılan kişi o kayıtla eşleşir; geçmiş maçları, golleri ve puanları onun olur.
ALTER TABLE invites ADD COLUMN player_id uuid REFERENCES players(id) ON DELETE CASCADE;
CREATE INDEX invites_player ON invites (player_id) WHERE player_id IS NOT NULL;
