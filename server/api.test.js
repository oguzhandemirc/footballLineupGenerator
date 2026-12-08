// Uçtan uca API testleri. Gerçek PostgreSQL ister:
//   TEST_DATABASE_URL (varsayılan postgres://localhost/kadrom_test)
// Her çalıştırmada şema sıfırlanır; bu veritabanını başka iş için kullanma.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { createPool, migrate } from './db.js';

const DB_URL = process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kadrom_test';

let pool;
let app;
let base;

beforeAll(async () => {
  pool = createPool(DB_URL);
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool);
  app = await createApp({
    pool,
    limits: { auth: { limit: 1000, windowMs: 1000 }, invite: { limit: 1000, windowMs: 1000 } },
    log: () => {},
  });
  await new Promise((r) => app.server.listen(0, r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});

afterAll(async () => {
  await app?.close();
  await pool?.end();
});

async function api(method, path, { token, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function register(name) {
  const r = await api('POST', '/api/auth/register', {
    body: { username: name, password: 'gizli123', displayName: name },
  });
  expect(r.status).toBe(201);
  return r.data.token;
}

describe('kimlik', () => {
  it('kayıt, giriş, hatalı şifre ve aynı kullanıcı adı', async () => {
    await register('ali');
    const dup = await api('POST', '/api/auth/register', {
      body: { username: 'ALI', password: 'gizli123' },
    });
    expect(dup.status).toBe(409);

    const bad = await api('POST', '/api/auth/login', { body: { username: 'ali', password: 'yanlis' } });
    expect(bad.status).toBe(401);

    const ok = await api('POST', '/api/auth/login', { body: { username: 'Ali', password: 'gizli123' } });
    expect(ok.status).toBe(200);
    const me = await api('GET', '/api/me', { token: ok.data.token });
    expect(me.data.user.username).toBe('ali');

    await api('POST', '/api/auth/logout', { token: ok.data.token });
    expect((await api('GET', '/api/me', { token: ok.data.token })).status).toBe(401);
  });
});

describe('grup, davet, maç, puanlama', () => {
  let admin;
  let memberToken;
  let outsider;
  let groupId;
  let code;

  beforeAll(async () => {
    admin = await register('kaptan');
    memberToken = await register('veli');
    outsider = await register('yabanci');
  });

  it('grup kurar; kuran kişi yönetici olur ve oyuncu kaydı açılır', async () => {
    const r = await api('POST', '/api/groups', {
      token: admin,
      body: { name: 'Salı Maçı', role: 'defans', score: 75 },
    });
    expect(r.status).toBe(201);
    groupId = r.data.id;
    expect(r.data.me.isAdmin).toBe(true);
    expect(r.data.players).toHaveLength(1);
    expect(r.data.players[0].score).toBe(75);
  });

  it('üye olmayan grubu göremez', async () => {
    expect((await api('GET', `/api/groups/${groupId}`, { token: outsider })).status).toBe(404);
  });

  it('davet süresi doğrulanır', async () => {
    const tooShort = await api('POST', `/api/groups/${groupId}/invites`, {
      token: admin,
      body: { ttlMinutes: 1 },
    });
    expect(tooShort.status).toBe(400);
    const tooLong = await api('POST', `/api/groups/${groupId}/invites`, {
      token: admin,
      body: { ttlMinutes: 60 * 24 * 365 },
    });
    expect(tooLong.status).toBe(400);
  });

  it('yönetici olmayan davet oluşturamaz', async () => {
    const r = await api('POST', `/api/groups/${groupId}/invites`, {
      token: outsider,
      body: { ttlMinutes: 60 },
    });
    expect(r.status).toBe(404);
  });

  it('davet kodu ile katılım; kod küçük harf ve tireyle de çalışır', async () => {
    const r = await api('POST', `/api/groups/${groupId}/invites`, {
      token: admin,
      body: { ttlMinutes: 60 * 24, maxUses: 2 },
    });
    expect(r.status).toBe(201);
    code = r.data.code;
    expect(code).toMatch(/^[A-Z2-9]{6}$/);

    const preview = await api('GET', `/api/invites/${code.slice(0, 3).toLowerCase()}-${code.slice(3)}`);
    expect(preview.data.status).toBe('active');
    expect(preview.data.group.name).toBe('Salı Maçı');

    const join = await api('POST', `/api/invites/${code}/join`, {
      token: memberToken,
      body: { role: 'hucum' },
    });
    expect(join.status).toBe(200);
    expect(join.data.groupId).toBe(groupId);

    // Tekrar katılmak kod hakkı harcamaz.
    await api('POST', `/api/invites/${code}/join`, { token: memberToken, body: {} });
    const view = await api('GET', `/api/groups/${groupId}`, { token: admin });
    expect(view.data.invites.find((i) => i.code === code).uses).toBe(1);
  });

  it('üye puanları göremez (yönetici açmadıkça)', async () => {
    const v = await api('GET', `/api/groups/${groupId}`, { token: memberToken });
    expect(v.data.me.isAdmin).toBe(false);
    expect(v.data.players.every((p) => p.score === null)).toBe(true);
    expect(v.data.invites).toBeUndefined();
  });

  it('kullanım sınırı dolan kod reddedilir', async () => {
    const third = await register('ucuncu');
    expect((await api('POST', `/api/invites/${code}/join`, { token: third, body: {} })).status).toBe(200);
    const fourth = await register('dorduncu');
    const r = await api('POST', `/api/invites/${code}/join`, { token: fourth, body: {} });
    expect(r.status).toBe(410);
    expect(r.data.code).toBe('used_up');
  });

  it('iptal edilen ve süresi dolan kod reddedilir', async () => {
    const created = await api('POST', `/api/groups/${groupId}/invites`, {
      token: admin,
      body: { ttlMinutes: 30 },
    });
    const c2 = created.data.code;
    await api('DELETE', `/api/groups/${groupId}/invites/${c2}`, { token: admin });
    const revoked = await api('POST', `/api/invites/${c2}/join`, { token: outsider, body: {} });
    expect(revoked.status).toBe(410);
    expect(revoked.data.code).toBe('revoked');

    const created3 = await api('POST', `/api/groups/${groupId}/invites`, {
      token: admin,
      body: { ttlMinutes: 30 },
    });
    await pool.query(`UPDATE invites SET expires_at = now() - interval '1 minute' WHERE code = $1`, [
      created3.data.code,
    ]);
    const expired = await api('POST', `/api/invites/${created3.data.code}/join`, {
      token: outsider,
      body: {},
    });
    expect(expired.status).toBe(410);
    expect(expired.data.code).toBe('expired');
  });

  it('haftalık maç: katılım, kadro, sonuç, puanlama, istatistik', async () => {
    // 5 oyuncu daha ekle
    for (const [name, role, score] of [
      ['Emre', 'kaleci', 80],
      ['Can', 'defans', 70],
      ['Mert', 'hucum', 72],
      ['Onur', 'her', 65],
      ['Kaan', 'defans', 68],
    ]) {
      await api('POST', `/api/groups/${groupId}/players`, { token: admin, body: { name, role, score } });
    }
    let view = (await api('GET', `/api/groups/${groupId}`, { token: admin })).data;
    const players = view.players;
    expect(players.length).toBe(7); // kaptan + veli + 5 eklenen (ucuncu kayıtsız katıldı)

    const created = await api('POST', `/api/groups/${groupId}/matches`, {
      token: admin,
      body: { startsAt: Date.now() + 86400000, place: 'Yıldız Halı Saha', capacity: 14 },
    });
    expect(created.status).toBe(201);
    const matchId = created.data.match.id;
    const second = await api('POST', `/api/groups/${groupId}/matches`, { token: admin, body: {} });
    expect(second.status).toBe(409);

    // Üye yalnız kendi katılımını değiştirebilir.
    const memberView = (await api('GET', `/api/groups/${groupId}`, { token: memberToken })).data;
    const myPid = memberView.me.playerId;
    const otherPid = players.find((p) => p.id !== myPid).id;
    expect(
      (
        await api('PUT', `/api/groups/${groupId}/matches/${matchId}/attendance/${myPid}`, {
          token: memberToken,
          body: { going: true },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await api('PUT', `/api/groups/${groupId}/matches/${matchId}/attendance/${otherPid}`, {
          token: memberToken,
          body: { going: true },
        })
      ).status,
    ).toBe(403);

    // Kadro: ilk 6 oyuncu (üye dahil)
    const ids = [myPid, ...players.filter((p) => p.id !== myPid).map((p) => p.id)].slice(0, 6);
    const lineup = {
      teams: [
        { name: 'Kartallar', color: 'mavi', slots: { gk: [ids[0]], def: [ids[1]], att: [ids[2]] } },
        { name: 'Aslanlar', color: 'sari', slots: { gk: [ids[3]], def: [ids[4]], att: [ids[5]] } },
      ],
      meta: { exact: true, scoreDiff: 2 },
    };
    const dup = structuredClone(lineup);
    dup.teams[1].slots.att = [ids[0]];
    expect(
      (await api('PUT', `/api/groups/${groupId}/matches/${matchId}/lineup`, { token: admin, body: { lineup: dup } }))
        .status,
    ).toBe(400);
    view = (
      await api('PUT', `/api/groups/${groupId}/matches/${matchId}/lineup`, { token: admin, body: { lineup } })
    ).data;
    expect(view.match.teams[0].name).toBe('Kartallar');
    expect(view.match.lineup.teams[1].slots.gk).toEqual([ids[3]]);

    // Puanlama maçtan önce kapalı
    expect(
      (
        await api('PUT', `/api/groups/${groupId}/matches/${matchId}/ratings`, {
          token: memberToken,
          body: { ratings: { [ids[1]]: 8 } },
        })
      ).status,
    ).toBe(409);

    // Gol toplamı skoru aşamaz
    expect(
      (
        await api('POST', `/api/groups/${groupId}/matches/${matchId}/result`, {
          token: admin,
          body: { scoreA: 1, scoreB: 0, goals: { [ids[0]]: 2 } },
        })
      ).status,
    ).toBe(400);
    const result = await api('POST', `/api/groups/${groupId}/matches/${matchId}/result`, {
      token: admin,
      body: { scoreA: 3, scoreB: 2, goals: { [ids[2]]: 2 } },
    });
    expect(result.status).toBe(200);
    expect(result.data.match).toBeNull();
    expect(result.data.lastMatch.scoreA).toBe(3);

    // Kendine puan veremez
    const self = await api('PUT', `/api/groups/${groupId}/matches/${matchId}/ratings`, {
      token: memberToken,
      body: { ratings: { [myPid]: 10 } },
    });
    expect(self.status).toBe(400);
    expect(self.data.error).toMatch(/Kendine/);

    // Oynamayan oyuncuya puan veremez
    const notPlayed = players.find((p) => !ids.includes(p.id));
    expect(
      (
        await api('PUT', `/api/groups/${groupId}/matches/${matchId}/ratings`, {
          token: memberToken,
          body: { ratings: { [notPlayed.id]: 7 } },
        })
      ).status,
    ).toBe(400);

    // Bekleyen puanlama görünür, puan verince azalır
    let mv = (await api('GET', `/api/groups/${groupId}`, { token: memberToken })).data;
    expect(mv.pendingRating.remaining).toBe(5);
    mv = (
      await api('PUT', `/api/groups/${groupId}/matches/${matchId}/ratings`, {
        token: memberToken,
        body: { ratings: { [ids[1]]: 9, [ids[2]]: 8 } },
      })
    ).data;
    expect(mv.pendingRating.remaining).toBe(3);

    // Yönetici (kaptan) de oynadı mı? Kaptanın oyuncu kaydı ids içinde olabilir.
    const adminPid = view.me.playerId;
    if (ids.includes(adminPid)) {
      await api('PUT', `/api/groups/${groupId}/matches/${matchId}/ratings`, {
        token: admin,
        body: { ratings: { [ids[2]]: 9 } },
      });
    }

    const detail = (await api('GET', `/api/groups/${groupId}/matches/${matchId}`, { token: memberToken })).data;
    expect(detail.scoreA).toBe(3);
    expect(detail.myRatings[ids[1]]).toBe(9);
    expect(detail.goals[ids[2]]).toBe(2);
    expect(detail.players.every((p) => p.score === null)).toBe(true);

    const stats = (await api('GET', `/api/groups/${groupId}/stats`, { token: memberToken })).data;
    expect(stats.matchCount).toBe(1);
    const winner = stats.table.find((r) => r.playerId === ids[0]);
    expect(winner.wins).toBe(1);
    expect(winner.points).toBe(3);
    expect(stats.highlights.topScorer.playerId).toBe(ids[2]);

    const history = (await api('GET', `/api/groups/${groupId}/matches`, { token: memberToken })).data;
    expect(history.matches).toHaveLength(1);
    expect(history.matches[0].teams[0].name).toBe('Kartallar');

    // Yeni hafta: takım adları önceki maçtan devralınır
    const next = await api('POST', `/api/groups/${groupId}/matches`, { token: admin, body: {} });
    expect(next.data.match.teams[0].name).toBe('Kartallar');
  });

  it('oyuncu silinince geçmişte adı kalır', async () => {
    const view = (await api('GET', `/api/groups/${groupId}`, { token: admin })).data;
    const victim = view.players.find((p) => p.name === 'Can');
    const after = (await api('DELETE', `/api/groups/${groupId}/players/${victim.id}`, { token: admin })).data;
    expect(after.players.some((p) => p.id === victim.id)).toBe(false);
    expect(after.archivedPlayers.some((p) => p.id === victim.id)).toBe(true);
  });

  it('kurucu ayrılamaz, üye ayrılabilir', async () => {
    expect((await api('POST', `/api/groups/${groupId}/leave`, { token: admin })).status).toBe(409);
    expect((await api('POST', `/api/groups/${groupId}/leave`, { token: memberToken })).status).toBe(200);
    expect((await api('GET', `/api/groups/${groupId}`, { token: memberToken })).status).toBe(404);
  });
});
