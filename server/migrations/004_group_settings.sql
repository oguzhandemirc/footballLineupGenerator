-- Grubun maç kuralları (yalnız kurucu değiştirir):
--   self_goals:    oynayan herkes maçtan sonraki 7 gün içinde kendi gol sayısını yazabilir.
--   peer_rating:   maç sonrası karşılıklı puanlama açık.
--   dynamic_score: arkadaş puanları oyuncunun gücünü haftadan haftaya oynatır (peer_rating açıkken).
ALTER TABLE groups
  ADD COLUMN self_goals boolean NOT NULL DEFAULT false,
  ADD COLUMN peer_rating boolean NOT NULL DEFAULT true,
  ADD COLUMN dynamic_score boolean NOT NULL DEFAULT false;
