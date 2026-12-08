-- Kadrom ilk şema

CREATE TABLE users (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username     text NOT NULL,
  display_name text NOT NULL,
  pass_hash    text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_username_lower ON users (lower(username));

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE groups (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  owner_id    uuid NOT NULL REFERENCES users(id),
  show_scores boolean NOT NULL DEFAULT false,
  version     integer NOT NULL DEFAULT 1,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Oyuncu silinmez, arşivlenir: geçmiş maçlarda adı görünmeye devam etmeli.
CREATE TABLE players (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id    uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  name        text NOT NULL,
  score       smallint NOT NULL CHECK (score BETWEEN 1 AND 99),
  role        text NOT NULL CHECK (role IN ('kaleci', 'defans', 'hucum', 'her')),
  archived_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX players_group ON players (group_id);

CREATE TABLE memberships (
  group_id  uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role      text NOT NULL CHECK (role IN ('admin', 'member')),
  player_id uuid REFERENCES players(id) ON DELETE SET NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
-- Bir oyuncu kaydını en fazla bir üye sahiplenebilir.
CREATE UNIQUE INDEX memberships_player ON memberships (player_id) WHERE player_id IS NOT NULL;
CREATE INDEX memberships_user ON memberships (user_id);

CREATE TABLE invites (
  code       text PRIMARY KEY,
  group_id   uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  max_uses   integer CHECK (max_uses > 0),
  uses       integer NOT NULL DEFAULT 0,
  revoked_at timestamptz
);
CREATE INDEX invites_group ON invites (group_id);

-- Takım kurarken uyulacak kurallar: "aynı takımda olsun" / "ayrı takımda olsun".
CREATE TABLE rules (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  a        uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  b        uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  kind     text NOT NULL CHECK (kind IN ('together', 'apart')),
  CHECK (a <> b)
);
CREATE UNIQUE INDEX rules_pair ON rules (group_id, least(a, b), greatest(a, b));

-- Her hafta bir maç. Bir grubun aynı anda tek açık maçı olur.
CREATE TABLE matches (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id     uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  starts_at    timestamptz,
  place        text NOT NULL DEFAULT '',
  capacity     smallint NOT NULL DEFAULT 14 CHECK (capacity BETWEEN 4 AND 30),
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'played', 'cancelled')),
  team_a_name  text NOT NULL,
  team_a_color text NOT NULL,
  team_b_name  text NOT NULL,
  team_b_color text NOT NULL,
  lineup_meta  jsonb,
  score_a      smallint CHECK (score_a >= 0),
  score_b      smallint CHECK (score_b >= 0),
  played_at    timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'played' OR (score_a IS NOT NULL AND score_b IS NOT NULL AND played_at IS NOT NULL))
);
CREATE INDEX matches_group ON matches (group_id, created_at DESC);
CREATE UNIQUE INDEX matches_one_open ON matches (group_id) WHERE status = 'open';

-- "Geliyorum / gelemiyorum". Yedek sırası responded_at'e göre.
CREATE TABLE match_attendance (
  match_id     uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id    uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  going        boolean NOT NULL,
  responded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, player_id)
);

-- Maçın kadrosu: kim hangi takımda, hangi mevkide oynadı. Geçmiş ve istatistik buradan.
CREATE TABLE match_lineup (
  match_id       uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id      uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  team           smallint NOT NULL CHECK (team IN (0, 1)),
  row            text NOT NULL CHECK (row IN ('gk', 'def', 'att')),
  idx            smallint NOT NULL CHECK (idx >= 0),
  score_snapshot smallint NOT NULL,
  goals          smallint NOT NULL DEFAULT 0 CHECK (goals >= 0),
  PRIMARY KEY (match_id, player_id),
  UNIQUE (match_id, team, row, idx)
);

-- Maçtan sonra oynayanların birbirine verdiği puan. Kendine puan verilemez.
CREATE TABLE match_ratings (
  match_id   uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  rater_id   uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  ratee_id   uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  score      smallint NOT NULL CHECK (score BETWEEN 1 AND 10),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, rater_id, ratee_id),
  CHECK (rater_id <> ratee_id)
);
CREATE INDEX match_ratings_ratee ON match_ratings (ratee_id);
