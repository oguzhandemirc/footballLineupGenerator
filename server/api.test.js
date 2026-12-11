// Uçtan uca API testleri. Gerçek PostgreSQL ister:
//   TEST_DATABASE_URL (varsayılan postgres://localhost/kadrom_test)
// Her çalıştırmada şema sıfırlanır; bu veritabanını başka iş için kullanma.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { createPool, migrate } from './db.js';
import { runNotifications } from './notify.js';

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
    const matchId = created.data.matches[0].id;
    // Grup bir havuz: aynı anda başka günde ikinci bir maç açılabilir.
    const second = await api('POST', `/api/groups/${groupId}/matches`, { token: admin, body: {} });
    expect(second.status).toBe(201);
    expect(second.data.matches).toHaveLength(2);
    const secondId = second.data.matches.find((x) => x.id !== matchId).id;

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
    const m1 = view.matches.find((x) => x.id === matchId);
    expect(m1.teams[0].name).toBe('Kartallar');
    expect(m1.lineup.teams[1].slots.gk).toEqual([ids[3]]);
    // Katılım maça özgü: ilk maça "geliyorum" demek ikinciye katılmak değil.
    const m2 = view.matches.find((x) => x.id === secondId);
    expect(m1.attendance.some((a) => a.playerId === myPid && a.going)).toBe(true);
    expect(m2.attendance).toHaveLength(0);
    expect(m2.lineup).toBeNull();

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
    expect(result.data.matches.map((x) => x.id)).toEqual([secondId]);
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

    // Yeni hafta: takım adları son oynanan maçtan devralınır
    const next = await api('POST', `/api/groups/${groupId}/matches`, {
      token: admin,
      body: { startsAt: Date.now() + 3 * 86400000 },
    });
    const fresh = next.data.matches.find((x) => x.startsAt && x.id !== secondId && x.id !== matchId);
    expect(fresh.teams[0].name).toBe('Kartallar');
  });

  it('düzenli maç her hafta bir kez açılır, saati değişince boş oturum taşınır', async () => {
    const r = await api('POST', `/api/groups/${groupId}/schedules`, {
      token: admin,
      body: { weekday: 4, minute: 22 * 60, place: 'Merkez Saha', capacity: 12 },
    });
    expect(r.status).toBe(201);
    const sched = r.data.schedules[0];
    expect(sched).toMatchObject({ weekday: 4, minute: 1320, capacity: 12 });
    const gen = r.data.matches.filter((x) => x.scheduleId === sched.id);
    expect(gen).toHaveLength(1);
    expect(gen[0].place).toBe('Merkez Saha');
    // İstanbul saatiyle perşembe 22:00
    const local = new Date(gen[0].startsAt + 3 * 3600000);
    expect([local.getUTCDay(), local.getUTCHours(), local.getUTCMinutes()]).toEqual([4, 22, 0]);

    // Zamanlayıcı tekrar çalışınca aynı hafta ikinci kez açılmaz.
    const { ensureScheduled } = await import('./schedules.js');
    expect(await ensureScheduled(pool, app.hub, { groupId })).toBe(0);

    // Saat değişince kimsenin cevap vermediği oturum yeni saate taşınır.
    const moved = await api('PATCH', `/api/groups/${groupId}/schedules/${sched.id}`, {
      token: admin,
      body: { weekday: 5, minute: 21 * 60 },
    });
    const gen2 = moved.data.matches.filter((x) => x.scheduleId === sched.id);
    expect(gen2).toHaveLength(1);
    expect(new Date(gen2[0].startsAt + 3 * 3600000).getUTCDay()).toBe(5);

    // Üye düzenli maç oluşturamaz.
    expect(
      (await api('POST', `/api/groups/${groupId}/schedules`, { token: memberToken, body: { weekday: 1, minute: 600 } }))
        .status,
    ).toBe(403);

    const removed = await api('DELETE', `/api/groups/${groupId}/schedules/${sched.id}`, { token: admin });
    expect(removed.data.schedules).toHaveLength(0);
    expect(removed.data.matches.some((x) => x.scheduleId === sched.id)).toBe(false);
  });

  it('selfie: yüklenir, kartta görünür, başka grupta da aynı fotoğraf ama ayrı puan', async () => {
    // 1×1 webp
    const webp =
      'data:image/webp;base64,UklGRkAAAABXRUJQVlA4IDQAAADwAQCdASoBAAEAAQAcJaACdLoB+AADsAD+8ut//NgVzXPv9//S4P0uD9Lg/9KQAAAAAAAAAA==';
    expect((await api('PUT', '/api/me/photo', { token: memberToken, body: { image: 'data:text/html;base64,PHA+' } })).status).toBe(400);
    expect(
      (await api('PUT', '/api/me/photo', { token: memberToken, body: { image: `data:image/png;base64,${Buffer.from('x'.repeat(100)).toString('base64')}` } }))
        .status,
    ).toBe(400);
    const up = await api('PUT', '/api/me/photo', { token: memberToken, body: { image: webp } });
    expect(up.status).toBe(200);
    const photoId = up.data.user.photoId;
    expect(photoId).toBeTruthy();

    const img = await fetch(`${base}/api/photos/${photoId}`);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/webp');

    const view = (await api('GET', `/api/groups/${groupId}`, { token: admin })).data;
    const mine = view.players.find((p) => p.id === view.members.find((x) => x.displayName === 'veli')?.playerId);
    expect(mine.photoId).toBe(photoId);

    // Aynı kişi ikinci bir gruba katılır: fotoğraf aynı, puan o gruba özel.
    const g2 = (await api('POST', '/api/groups', { token: admin, body: { name: 'Cuma Akşamı' } })).data;
    const inv = (await api('POST', `/api/groups/${g2.id}/invites`, { token: admin, body: { ttlMinutes: 60 } })).data;
    await api('POST', `/api/invites/${inv.code}/join`, { token: memberToken, body: { role: 'hucum' } });
    const g2view = (await api('GET', `/api/groups/${g2.id}`, { token: admin })).data;
    const meThere = g2view.players.find((p) => p.claimedBy === 'veli');
    expect(meThere.photoId).toBe(photoId);
    await api('PATCH', `/api/groups/${g2.id}/players/${meThere.id}`, { token: admin, body: { score: 91 } });
    const a = (await api('GET', `/api/groups/${groupId}`, { token: admin })).data.players.find((p) => p.photoId === photoId);
    const b = (await api('GET', `/api/groups/${g2.id}`, { token: admin })).data.players.find((p) => p.photoId === photoId);
    expect(a.score).not.toBe(91);
    expect(b.score).toBe(91);

    // Kaldırınca kartlardan da kalkar.
    const del = await api('DELETE', '/api/me/photo', { token: memberToken });
    expect(del.data.user.photoId).toBeNull();
    expect((await fetch(`${base}/api/photos/${photoId}`)).status).toBe(404);
  });

  it('telefonla haber veren arkadaş: havuza eklenip maça yazılır, özel bağlantıyla hesabına kavuşur', async () => {
    const match = (
      await api('POST', `/api/groups/${groupId}/matches`, {
        token: admin,
        body: { startsAt: Date.now() + 9 * 24 * 3600 * 1000 },
      })
    ).data.matches.at(-1);
    const added = await api('POST', `/api/groups/${groupId}/players`, {
      token: admin,
      body: { name: 'Telefoncu Tarık', role: 'hucum', score: 77, attendMatchId: match.id },
    });
    expect(added.status).toBe(200);
    const tarik = added.data.players.find((p) => p.name === 'Telefoncu Tarık');
    const att = added.data.matches.find((x) => x.id === match.id).attendance;
    expect(att.some((a) => a.playerId === tarik.id && a.going)).toBe(true);

    // Üye bağlantı üretemez; yönetici üretir, ikinci istekte aynı bağlantı döner.
    expect(
      (await api('POST', `/api/groups/${groupId}/players/${tarik.id}/invite`, { token: outsider })).status,
    ).toBe(404);
    const inv = await api('POST', `/api/groups/${groupId}/players/${tarik.id}/invite`, { token: admin });
    expect(inv.status).toBe(201);
    expect(inv.data.group.playerInvites[tarik.id].code).toBe(inv.data.code);
    expect(inv.data.group.invites.some((i) => i.code === inv.data.code)).toBe(false);
    const again = await api('POST', `/api/groups/${groupId}/players/${tarik.id}/invite`, { token: admin });
    expect(again.data.code).toBe(inv.data.code);

    const tarikToken = await register('tarik');
    const preview = await api('GET', `/api/invites/${inv.data.code}`, { token: tarikToken });
    expect(preview.data.status).toBe('active');
    expect(preview.data.player.name).toBe('Telefoncu Tarık');

    // Gövdede başka kayıt istese de bağlantının kaydına bağlanır.
    const join = await api('POST', `/api/invites/${inv.data.code}/join`, {
      token: tarikToken,
      body: { role: 'kaleci' },
    });
    expect(join.status).toBe(200);
    const mine = (await api('GET', `/api/groups/${groupId}`, { token: tarikToken })).data;
    expect(mine.me.playerId).toBe(tarik.id);
    expect(mine.matches.find((x) => x.id === match.id).attendance.some((a) => a.playerId === tarik.id)).toBe(true);

    // Bağlantı tek kişilik: başkası kullanamaz, kayıt artık bağlı.
    const late = await api('GET', `/api/invites/${inv.data.code}`, { token: outsider });
    expect(late.data.status).toBe('claimed');
    expect((await api('POST', `/api/invites/${inv.data.code}/join`, { token: outsider, body: {} })).status).toBe(410);
    expect(
      (await api('POST', `/api/groups/${groupId}/players/${tarik.id}/invite`, { token: admin })).status,
    ).toBe(409);
  });

  it('yönetici yedekteki oyuncuyu kadrodakiyle takas eder', async () => {
    const view = (
      await api('POST', `/api/groups/${groupId}/matches`, {
        token: admin,
        body: { startsAt: Date.now() + 12 * 24 * 3600 * 1000, capacity: 4 },
      })
    ).data;
    const match = view.matches.at(-1);
    const ids = view.players.slice(0, 5).map((p) => p.id);
    for (const pid of ids) {
      await api('PUT', `/api/groups/${groupId}/matches/${match.id}/attendance/${pid}`, {
        token: admin,
        body: { going: true },
      });
      await new Promise((r) => setTimeout(r, 5)); // sıra belli olsun
    }
    const [first, , , , last] = ids; // last yedekte
    const bad = await api('POST', `/api/groups/${groupId}/matches/${match.id}/attendance/swap`, {
      token: memberToken,
      body: { in: last, out: first },
    });
    expect(bad.status).toBe(403);
    const r = await api('POST', `/api/groups/${groupId}/matches/${match.id}/attendance/swap`, {
      token: admin,
      body: { in: last, out: first },
    });
    expect(r.status).toBe(200);
    const att = r.data.matches.find((x) => x.id === match.id).attendance.filter((a) => a.going);
    const order = att.sort((a, b) => a.respondedAt - b.respondedAt).map((a) => a.playerId);
    expect(order.indexOf(last)).toBeLessThan(order.indexOf(first));
    expect(order.at(-1)).toBe(first);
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

describe('maç kuralları (kurucu ayarları)', () => {
  let owner;
  let helper; // yönetici ama kurucu değil
  let member;
  let bench; // grupta ama kadroda değil
  let gid;
  let pid; // ad → oyuncu kimliği
  let matchId;

  const patch = (token, body) => api('PATCH', `/api/groups/${gid}`, { token, body });
  const view = async (token) => (await api('GET', `/api/groups/${gid}`, { token })).data;
  const myGoals = (token, goals) =>
    api('PUT', `/api/groups/${gid}/matches/${matchId}/my-goals`, { token, body: { goals } });

  beforeAll(async () => {
    owner = await register('sahip');
    helper = await register('yardimci');
    member = await register('uye');
    bench = await register('yedek');
    gid = (await api('POST', '/api/groups', { token: owner, body: { name: 'Kural Maçı', score: 70 } })).data.id;
    const inv = (await api('POST', `/api/groups/${gid}/invites`, { token: owner, body: { ttlMinutes: 60 } })).data;
    for (const t of [helper, member, bench]) {
      await api('POST', `/api/invites/${inv.code}/join`, { token: t, body: { role: 'her' } });
    }
    let v = await view(owner);
    const helperUid = v.members.find((x) => x.displayName === 'yardimci').userId;
    await api('PATCH', `/api/groups/${gid}/members/${helperUid}`, { token: owner, body: { role: 'admin' } });
    v = (await api('POST', `/api/groups/${gid}/players`, { token: owner, body: { name: 'Ahmet', score: 50, role: 'her' } }))
      .data;
    pid = Object.fromEntries(
      v.players.map((p) => [v.members.find((x) => x.playerId === p.id)?.displayName ?? p.name, p.id]),
    );
  });

  it('varsayılanlar herkese görünür; yalnız kurucu değiştirir', async () => {
    expect((await view(member)).settings).toEqual({ selfGoals: false, peerRating: true, dynamicScore: false });

    const byHelper = await patch(helper, { selfGoals: true });
    expect(byHelper.status).toBe(403);
    expect(byHelper.data.error).toMatch(/kuran kişi/);
    expect((await patch(member, { peerRating: false })).status).toBe(403);
    // Yönetici kural dışı ayarları değiştirmeye devam eder.
    expect((await patch(helper, { name: 'Kural Maçı 2' })).status).toBe(200);

    const ok = await patch(owner, { selfGoals: true, dynamicScore: true });
    expect(ok.status).toBe(200);
    expect(ok.data.settings).toEqual({ selfGoals: true, peerRating: true, dynamicScore: true });
    expect((await view(member)).settings.selfGoals).toBe(true);
    await patch(owner, { selfGoals: false, dynamicScore: false });
  });

  it('kendi golünü yazma: kural açıkken, yalnız kadrodaki, takım skoru aşılmadan', async () => {
    const created = await api('POST', `/api/groups/${gid}/matches`, { token: owner, body: {} });
    matchId = created.data.matches[0].id;
    const lineup = {
      teams: [
        { name: 'A', color: 'mavi', slots: { gk: [pid.sahip], def: [pid.uye], att: [] } },
        { name: 'B', color: 'sari', slots: { gk: [pid.yardimci], def: [pid.Ahmet], att: [] } },
      ],
      meta: {},
    };
    expect((await api('PUT', `/api/groups/${gid}/matches/${matchId}/lineup`, { token: owner, body: { lineup } })).status).toBe(
      200,
    );
    await patch(owner, { selfGoals: true });
    expect((await myGoals(member, 1)).status).toBe(409); // maç henüz oynanmadı
    await patch(owner, { selfGoals: false });

    await api('POST', `/api/groups/${gid}/matches/${matchId}/result`, {
      token: owner,
      body: { scoreA: 2, scoreB: 1, goals: { [pid.sahip]: 1 } },
    });

    const off = await myGoals(member, 1);
    expect(off.status).toBe(409);
    expect(off.data.error).toMatch(/yönetici/);
    let detail = (await api('GET', `/api/groups/${gid}/matches/${matchId}`, { token: member })).data;
    expect(detail.canSetGoals).toBe(false);

    await patch(owner, { selfGoals: true });
    detail = (await api('GET', `/api/groups/${gid}/matches/${matchId}`, { token: member })).data;
    expect(detail.canSetGoals).toBe(true);
    expect(detail.myGoals).toBe(0);

    expect((await myGoals(member, 1)).status).toBe(200); // 1 + 1 = 2 ≤ 2
    const over = await myGoals(member, 2); // 1 + 2 > 2
    expect(over.status).toBe(400);
    expect(over.data.error).toMatch(/skorundan fazla/);
    expect((await myGoals(bench, 1)).status).toBe(403); // kadroda değil
    expect((await myGoals(member, -1)).status).toBe(400);

    detail = (await api('GET', `/api/groups/${gid}/matches/${matchId}`, { token: member })).data;
    expect(detail.goals).toEqual({ [pid.sahip]: 1, [pid.uye]: 1 });

    // Yönetici her şeyi düzeltmeye devam eder.
    const fix = await api('POST', `/api/groups/${gid}/matches/${matchId}/result`, {
      token: helper,
      body: { scoreA: 2, scoreB: 1, goals: { [pid.uye]: 2, [pid.Ahmet]: 1 } },
    });
    expect(fix.status).toBe(200);
    detail = (await api('GET', `/api/groups/${gid}/matches/${matchId}`, { token: member })).data;
    expect(detail.myGoals).toBe(2);
  });

  it('puanlama kapalıyken puan verilemez ve bekleyen puanlama çıkmaz', async () => {
    expect((await view(member)).pendingRating).toBeTruthy();
    await patch(owner, { peerRating: false });
    expect((await view(member)).pendingRating).toBeNull();
    const r = await api('PUT', `/api/groups/${gid}/matches/${matchId}/ratings`, {
      token: member,
      body: { ratings: { [pid.Ahmet]: 8 } },
    });
    expect(r.status).toBe(409);
    expect(r.data.error).toMatch(/puanlama kapalı/);
    const detail = (await api('GET', `/api/groups/${gid}/matches/${matchId}`, { token: member })).data;
    expect(detail.canRate).toBe(false);
    await patch(owner, { peerRating: true });
  });

  it('dinamik güç: arkadaş puanları görünümdeki gücü değiştirir, temel puan yöneticide', async () => {
    const ahmet = (v) => v.players.find((p) => p.id === pid.Ahmet);
    for (const t of [owner, helper, member]) {
      const r = await api('PUT', `/api/groups/${gid}/matches/${matchId}/ratings`, {
        token: t,
        body: { ratings: { [pid.Ahmet]: 10 } },
      });
      expect(r.status).toBe(200);
    }
    // Kapalıyken temel puan.
    expect(ahmet(await view(owner))).toMatchObject({ score: 50, baseScore: 50 });

    await patch(owner, { dynamicScore: true });
    // n=1 (3 oy, ort. 10): 50·0.9 + 100·0.1 = 55
    expect(ahmet(await view(owner))).toMatchObject({ score: 55, baseScore: 50 });
    expect(ahmet(await view(helper))).toMatchObject({ score: 55, baseScore: 50 });
    // 1 oy alan sayılmaz: uye yalnız sahipten oy alsın.
    await api('PUT', `/api/groups/${gid}/matches/${matchId}/ratings`, { token: owner, body: { ratings: { [pid.uye]: 1 } } });
    expect((await view(owner)).players.find((p) => p.id === pid.uye).score).toBe(60);

    // Puan gizliyken üyeye ne güç ne temel puan gider.
    const mv = ahmet(await view(member));
    expect(mv.score).toBeNull();
    expect(mv).not.toHaveProperty('baseScore');
    await patch(owner, { showScores: true });
    const shown = ahmet(await view(member));
    expect(shown.score).toBe(55);
    expect(shown).not.toHaveProperty('baseScore');
    await patch(owner, { showScores: false });

    // Puanlama kapanınca dinamik güç de devre dışı.
    await patch(owner, { peerRating: false });
    expect(ahmet(await view(owner)).score).toBe(50);
    await patch(owner, { peerRating: true });

    // Kadro, kurulduğu günkü güncel gücü saklar.
    const next = await api('POST', `/api/groups/${gid}/matches`, { token: owner, body: {} });
    const nid = next.data.matches[0].id;
    const lineup = {
      teams: [
        { name: 'A', color: 'mavi', slots: { gk: [pid.sahip], def: [], att: [] } },
        { name: 'B', color: 'sari', slots: { gk: [pid.Ahmet], def: [], att: [] } },
      ],
      meta: {},
    };
    await api('PUT', `/api/groups/${gid}/matches/${nid}/lineup`, { token: owner, body: { lineup } });
    const d = (await api('GET', `/api/groups/${gid}/matches/${nid}`, { token: owner })).data;
    expect(d.players.find((p) => p.id === pid.Ahmet).score).toBe(55);
  });
});

describe('mobil: cihazlar ve maç sonrası bildirimler', () => {
  let owner;
  let p1; // cihazı var
  let p2; // cihazı yok
  let gid;
  let matchId;
  let ids; // [owner, p1, p2, hesapsız]
  const sent = [];
  const fakePush = {
    enabled: true,
    async send(token, n) {
      sent.push({ token, ...n });
      return token === 'olu-belirtec' ? { ok: false, unregistered: true } : { ok: true };
    },
  };
  const run = async () => {
    sent.length = 0;
    await runNotifications(pool, fakePush, { log: () => {} });
    return sent.map((s) => [s.token, s.title]);
  };

  beforeAll(async () => {
    owner = await register('bildirimci');
    p1 = await register('oyuncu1');
    p2 = await register('oyuncu2');
    gid = (await api('POST', '/api/groups', { token: owner, body: { name: 'Cuma Maçı', score: 70 } })).data.id;
    const inv = (await api('POST', `/api/groups/${gid}/invites`, { token: owner, body: { ttlMinutes: 60 } })).data;
    for (const t of [p1, p2]) await api('POST', `/api/invites/${inv.code}/join`, { token: t, body: { role: 'her' } });
    const v = (
      await api('POST', `/api/groups/${gid}/players`, { token: owner, body: { name: 'Telefoncu', score: 60, role: 'her' } })
    ).data;
    const pidOf = (name) => v.players.find((p) => (v.members.find((x) => x.playerId === p.id)?.displayName ?? p.name) === name).id;
    ids = ['bildirimci', 'oyuncu1', 'oyuncu2', 'Telefoncu'].map(pidOf);
    const created = await api('POST', `/api/groups/${gid}/matches`, {
      token: owner,
      body: { startsAt: Date.now() + 86400000, capacity: 14 },
    });
    matchId = created.data.matches[0].id;
    await api('PUT', `/api/groups/${gid}/matches/${matchId}/lineup`, {
      token: owner,
      body: {
        lineup: {
          teams: [
            { name: 'A', color: 'mavi', slots: { gk: [ids[0]], def: [], att: [ids[1]] } },
            { name: 'B', color: 'sari', slots: { gk: [ids[2]], def: [], att: [ids[3]] } },
          ],
          meta: {},
        },
      },
    });
  });

  it('cihaz kaydı: oturum ister, platform doğrulanır, başka hesaba geçer, yalnız sahibi siler', async () => {
    expect((await api('POST', '/api/me/devices', { body: { token: 'x', platform: 'ios' } })).status).toBe(401);
    expect((await api('POST', '/api/me/devices', { token: p1, body: { token: 'x', platform: 'windows' } })).status).toBe(400);
    expect((await api('POST', '/api/me/devices', { token: p1, body: { token: '', platform: 'ios' } })).status).toBe(400);

    // Aynı telefon önce p2 ile, sonra p1 ile giriş yaptı.
    expect((await api('POST', '/api/me/devices', { token: p2, body: { token: 'tel-1:abc', platform: 'android' } })).status).toBe(200);
    expect((await api('POST', '/api/me/devices', { token: p1, body: { token: 'tel-1:abc', platform: 'android' } })).status).toBe(200);
    const owners = async (tok) => (await pool.query('SELECT user_id FROM devices WHERE token = $1', [tok])).rows;
    expect(await owners('tel-1:abc')).toHaveLength(1);

    await api('POST', '/api/me/devices', { token: owner, body: { token: 'kaptan-ios', platform: 'ios' } });
    await api('POST', '/api/me/devices', { token: owner, body: { token: 'olu-belirtec', platform: 'ios' } });
    // Başkasının belirtecini silemez.
    await api('DELETE', `/api/me/devices/${encodeURIComponent('tel-1:abc')}`, { token: p2 });
    expect(await owners('tel-1:abc')).toHaveLength(1);
    await api('POST', '/api/me/devices', { token: p1, body: { token: 'gecici', platform: 'ios' } });
    expect((await api('DELETE', '/api/me/devices/gecici', { token: p1 })).status).toBe(200);
    expect(await owners('gecici')).toHaveLength(0);
  });

  it('sonucu girilmemiş maç yöneticiye, puanlama oynayanlara bir kez gider; ölü belirteç silinir', async () => {
    // Henüz zamanı gelmedi.
    expect(await run()).toEqual([]);

    // Maç 2 saat önce başladı, sonuç yok → yalnız yöneticiye (iki cihazına) "sonucu gir".
    await pool.query(`UPDATE matches SET starts_at = now() - interval '2 hours' WHERE id = $1`, [matchId]);
    expect((await run()).sort()).toEqual([
      ['kaptan-ios', 'Cuma Maçı · Maç bitti mi?'],
      ['olu-belirtec', 'Cuma Maçı · Maç bitti mi?'],
    ]);
    expect(sent[0].data.path).toBe(`/g/${gid}/mac/${matchId}`);
    // Geçersiz belirteç silindi; ikinci çalıştırmada tekrar gitmez.
    expect((await pool.query(`SELECT 1 FROM devices WHERE token = 'olu-belirtec'`)).rows).toHaveLength(0);
    expect(await run()).toEqual([]);

    await api('POST', `/api/groups/${gid}/matches/${matchId}/result`, { token: owner, body: { scoreA: 2, scoreB: 1 } });
    expect(await run()).toEqual([]); // 20 dakika dolmadı
    await pool.query(`UPDATE matches SET played_at = now() - interval '25 minutes' WHERE id = $1`, [matchId]);
    const rate = await run();
    expect(rate.sort()).toEqual([
      ['kaptan-ios', 'Cuma Maçı · Maç bitti!'],
      ['tel-1:abc', 'Cuma Maçı · Maç bitti!'],
    ]);
    expect(sent[0].data.path).toBe(`/g/${gid}/gecmis/${matchId}`);
    expect(await run()).toEqual([]);

    // oyuncu1 herkesi puanladı; ertesi gün hatırlatma yalnız kaptana.
    await api('PUT', `/api/groups/${gid}/matches/${matchId}/ratings`, {
      token: p1,
      body: { ratings: { [ids[0]]: 7, [ids[2]]: 8, [ids[3]]: 6 } },
    });
    await pool.query(`UPDATE matches SET played_at = now() - interval '24 hours 5 minutes' WHERE id = $1`, [matchId]);
    expect(await run()).toEqual([['kaptan-ios', 'Cuma Maçı · Puanın eksik']]);
    expect(await run()).toEqual([]);
  });

  it('gönderim kapalıysa (FCM ayarı yok) hiçbir şey yapmaz', async () => {
    expect(await runNotifications(pool, { enabled: false, send: () => { throw new Error('çağrılmamalı'); } })).toBe(0);
  });
});

describe('hesabı silme', () => {
  const webp =
    'data:image/webp;base64,UklGRkAAAABXRUJQVlA4IDQAAADwAQCdASoBAAEAAQAcJaACdLoB+AADsAD+8ut//NgVzXPv9//S4P0uD9Lg/9KQAAAAAAAAAA==';
  const del = (token, password) => api('DELETE', '/api/me', { token, body: { password } });

  it('şifre doğrulanır; oturum düşmez', async () => {
    const t = await register('silinecek0');
    const r = await del(t, 'yanlis');
    expect(r.status).toBe(403);
    expect(r.data.code).toBe('wrong_password');
    expect((await api('GET', '/api/me', { token: t })).status).toBe(200);
  });

  it('kurduğu grup yöneticiye devredilir, oyuncu kaydı ve maç geçmişi kalır; oturum, cihaz, fotoğraf silinir', async () => {
    const owner = await register('silinecek');
    const early = await register('eskiuye');
    const admin2 = await register('yonetici2');
    const gid = (await api('POST', '/api/groups', { token: owner, body: { name: 'Devir Maçı', score: 70 } })).data.id;
    const inv = (await api('POST', `/api/groups/${gid}/invites`, { token: owner, body: { ttlMinutes: 60 } })).data;
    await api('POST', `/api/invites/${inv.code}/join`, { token: early, body: { role: 'her' } });
    await api('POST', `/api/invites/${inv.code}/join`, { token: admin2, body: { role: 'her' } });
    let v = (await api('GET', `/api/groups/${gid}`, { token: owner })).data;
    const admin2Uid = v.members.find((x) => x.displayName === 'yonetici2').userId;
    await api('PATCH', `/api/groups/${gid}/members/${admin2Uid}`, { token: owner, body: { role: 'admin' } });
    const ownerPid = v.me.playerId;
    const otherPid = v.players.find((p) => p.id !== ownerPid).id;

    // Oynanmış bir maç: geçmişte kurucunun adı kalmalı.
    const mid = (await api('POST', `/api/groups/${gid}/matches`, { token: owner, body: {} })).data.matches[0].id;
    await api('PUT', `/api/groups/${gid}/matches/${mid}/lineup`, {
      token: owner,
      body: {
        lineup: {
          teams: [
            { name: 'A', color: 'mavi', slots: { gk: [ownerPid], def: [], att: [] } },
            { name: 'B', color: 'sari', slots: { gk: [otherPid], def: [], att: [] } },
          ],
          meta: {},
        },
      },
    });
    await api('POST', `/api/groups/${gid}/matches/${mid}/result`, { token: owner, body: { scoreA: 1, scoreB: 0 } });

    const photoId = (await api('PUT', '/api/me/photo', { token: owner, body: { image: webp } })).data.user.photoId;
    await api('POST', '/api/me/devices', { token: owner, body: { token: 'silinecek-tel', platform: 'ios' } });
    const ownerUid = (await api('GET', '/api/me', { token: owner })).data.user.id;
    // Tek başına kurduğu ikinci grup silinir.
    const solo = (await api('POST', '/api/groups', { token: owner, body: { name: 'Yalnız Grup' } })).data.id;

    expect((await del(owner, 'gizli123')).status).toBe(200);

    expect((await api('GET', '/api/me', { token: owner })).status).toBe(401);
    expect((await api('POST', '/api/auth/login', { body: { username: 'silinecek', password: 'gizli123' } })).status).toBe(401);
    const left = async (sql, params) => (await pool.query(sql, params)).rows.length;
    expect(await left('SELECT 1 FROM devices WHERE user_id = $1', [ownerUid])).toBe(0);
    expect(await left('SELECT 1 FROM sessions WHERE user_id = $1', [ownerUid])).toBe(0);
    expect(await left('SELECT 1 FROM photos WHERE id = $1', [photoId])).toBe(0);
    expect(await left('SELECT 1 FROM groups WHERE id = $1', [solo])).toBe(0);

    // Grup en eski yöneticiye geçti (üye "eskiuye" daha önce katılsa da).
    v = (await api('GET', `/api/groups/${gid}`, { token: admin2 })).data;
    expect(v.me.isOwner).toBe(true);
    expect(v.me.isAdmin).toBe(true);
    expect(v.members.map((x) => x.displayName).sort()).toEqual(['eskiuye', 'yonetici2']);
    // Oyuncu kaydı hesapsız oyuncu olarak kalır; maç geçmişi bozulmaz.
    expect(v.players.some((p) => p.id === ownerPid)).toBe(true);
    const d = (await api('GET', `/api/groups/${gid}/matches/${mid}`, { token: admin2 })).data;
    expect(d.players.some((p) => p.id === ownerPid)).toBe(true);
    // Açtığı davet hâlâ geçerli.
    const late = await register('gecgelen');
    expect((await api('POST', `/api/invites/${inv.code}/join`, { token: late, body: { role: 'her' } })).status).toBe(200);
  });

  it('yönetici yoksa en eski üyeye devredilir', async () => {
    const owner = await register('silinecek2');
    const first = await register('ilkuye');
    const second = await register('ikinciuye');
    const gid = (await api('POST', '/api/groups', { token: owner, body: { name: 'Sıra Maçı' } })).data.id;
    const inv = (await api('POST', `/api/groups/${gid}/invites`, { token: owner, body: { ttlMinutes: 60 } })).data;
    await api('POST', `/api/invites/${inv.code}/join`, { token: first, body: {} });
    await api('POST', `/api/invites/${inv.code}/join`, { token: second, body: {} });
    expect((await del(owner, 'gizli123')).status).toBe(200);
    const v = (await api('GET', `/api/groups/${gid}`, { token: first })).data;
    expect(v.me.isOwner).toBe(true);
    expect(v.me.isAdmin).toBe(true);
  });
});

describe('kullanıcı içeriği: şikâyet, engelleme, uygunsuz ad (App Store 1.2)', () => {
  const webp =
    'data:image/webp;base64,UklGRkAAAABXRUJQVlA4IDQAAADwAQCdASoBAAEAAQAcJaACdLoB+AADsAD+8ut//NgVzXPv9//S4P0uD9Lg/9KQAAAAAAAAAA==';
  let owner;
  let rude;
  let viewer;
  let gid;
  let pid; // displayName → playerId
  let uid; // displayName → userId

  beforeAll(async () => {
    owner = await register('ugc_kurucu');
    rude = await register('ugc_kaba');
    viewer = await register('ugc_bakan');
    gid = (await api('POST', '/api/groups', { token: owner, body: { name: 'Pazar Maçı' } })).data.id;
    const inv = (await api('POST', `/api/groups/${gid}/invites`, { token: owner, body: { ttlMinutes: 60 } })).data;
    for (const t of [rude, viewer]) await api('POST', `/api/invites/${inv.code}/join`, { token: t, body: { role: 'her' } });
    const v = (await api('GET', `/api/groups/${gid}`, { token: owner })).data;
    pid = Object.fromEntries(v.members.map((x) => [x.displayName, x.playerId]));
    uid = Object.fromEntries(v.members.map((x) => [x.displayName, x.userId]));
  });

  it('üye bir oyuncuyu şikâyet eder; 24 saatte tekrarı yeni kayıt açmaz; kendini şikâyet edemez', async () => {
    const report = (token, playerId, body) =>
      api('POST', `/api/groups/${gid}/players/${playerId}/report`, { token, body });
    expect((await report(viewer, pid.ugc_kaba, { reason: 'yok' })).status).toBe(400);
    expect((await report(viewer, pid.ugc_kaba, { reason: 'other', note: 'x'.repeat(301) })).status).toBe(400);
    expect((await report(viewer, pid.ugc_bakan, { reason: 'other' })).status).toBe(400);
    const outsider = await register('ugc_disari');
    expect((await report(outsider, pid.ugc_kaba, { reason: 'photo' })).status).toBe(404);

    const ok = await report(viewer, pid.ugc_kaba, { reason: 'photo', note: '  uygunsuz   selfie ' });
    expect(ok.status).toBe(200);
    expect(ok.data).toEqual({ ok: true });
    expect((await report(viewer, pid.ugc_kaba, { reason: 'abuse' })).status).toBe(200);
    // Yönetici de şikâyet edebilir; ayrı kayıt.
    expect((await report(owner, pid.ugc_kaba, { reason: 'name' })).status).toBe(200);

    const { rows } = await pool.query(
      `SELECT reporter_user_id, reported_user_id, reason, note, resolved_at FROM reports
        WHERE player_id = $1 ORDER BY created_at`,
      [pid.ugc_kaba],
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      reporter_user_id: uid.ugc_bakan,
      reported_user_id: uid.ugc_kaba,
      reason: 'photo',
      note: 'uygunsuz selfie',
      resolved_at: null,
    });
    expect(rows[1]).toMatchObject({ reporter_user_id: uid.ugc_kurucu, reason: 'name' });
  });

  it('engelleyen, engellenenin fotoğrafını grup görünümünde ve maç ayrıntısında görmez; başkaları görür', async () => {
    const photoId = (await api('PUT', '/api/me/photo', { token: rude, body: { image: webp } })).data.user.photoId;
    const mid = (await api('POST', `/api/groups/${gid}/matches`, { token: owner, body: {} })).data.matches[0].id;
    await api('PUT', `/api/groups/${gid}/matches/${mid}/lineup`, {
      token: owner,
      body: {
        lineup: {
          teams: [
            { name: 'A', color: 'mavi', slots: { gk: [pid.ugc_kaba], def: [], att: [] } },
            { name: 'B', color: 'sari', slots: { gk: [pid.ugc_bakan], def: [], att: [] } },
          ],
          meta: {},
        },
      },
    });
    const card = async (token) =>
      (await api('GET', `/api/groups/${gid}`, { token })).data.players.find((p) => p.id === pid.ugc_kaba);
    const detailPhoto = async (token) =>
      (await api('GET', `/api/groups/${gid}/matches/${mid}`, { token })).data.players.find((p) => p.id === pid.ugc_kaba)
        .photoId;

    expect(await card(viewer)).toMatchObject({ photoId, blocked: false });

    expect((await api('PUT', `/api/me/blocks/${uid.ugc_bakan}`, { token: viewer })).status).toBe(400);
    expect((await api('PUT', '/api/me/blocks/bozuk', { token: viewer })).status).toBe(404);
    const stranger = await register('ugc_yabanci');
    const strangerId = (await api('GET', '/api/me', { token: stranger })).data.user.id;
    expect((await api('PUT', `/api/me/blocks/${strangerId}`, { token: viewer })).status).toBe(404);

    expect((await api('PUT', `/api/me/blocks/${uid.ugc_kaba}`, { token: viewer })).status).toBe(200);
    expect((await api('PUT', `/api/me/blocks/${uid.ugc_kaba}`, { token: viewer })).status).toBe(200); // tekrar: sorun yok
    expect(await card(viewer)).toMatchObject({ photoId: null, blocked: true });
    expect(await detailPhoto(viewer)).toBeNull();
    expect(JSON.stringify((await api('GET', `/api/groups/${gid}`, { token: viewer })).data)).not.toContain(photoId);
    // Engellemeyenler görmeye devam eder.
    expect(await card(owner)).toMatchObject({ photoId, blocked: false });
    expect(await detailPhoto(owner)).toBe(photoId);

    expect((await api('DELETE', `/api/me/blocks/${uid.ugc_kaba}`, { token: viewer })).status).toBe(200);
    expect(await card(viewer)).toMatchObject({ photoId, blocked: false });
    expect(await detailPhoto(viewer)).toBe(photoId);
  });

  it('uygunsuz adlar reddedilir: kullanıcı, görünen ad, grup, oyuncu, takım', async () => {
    const msg = 'Bu ad uygun değil. Başka bir ad yaz.';
    const reg = await api('POST', '/api/auth/register', {
      body: { username: 'temiz_ad', password: 'gizli123', displayName: 'Orospu Çocuğu' },
    });
    expect(reg.status).toBe(400);
    expect(reg.data.error).toBe(msg);
    expect(
      (await api('POST', '/api/auth/register', { body: { username: 'kral_amk', password: 'gizli123' } })).status,
    ).toBe(400);
    expect((await api('PATCH', '/api/me', { token: rude, body: { displayName: 'SİKTİR' } })).status).toBe(400);
    expect((await api('POST', '/api/groups', { token: owner, body: { name: 'Fuck FC' } })).status).toBe(400);
    expect((await api('PATCH', `/api/groups/${gid}`, { token: owner, body: { name: 'piç takımı' } })).status).toBe(400);
    const p = await api('POST', `/api/groups/${gid}/players`, {
      token: owner,
      body: { name: 'Yavşak', score: 60, role: 'her' },
    });
    expect(p.status).toBe(400);
    expect(p.data.error).toBe(msg);
    expect(
      (await api('POST', `/api/groups/${gid}/matches`, {
        token: owner,
        body: { teams: [{ name: 'Göt Kalesi', color: 'mavi' }] },
      })).status,
    ).toBe(400);
    // Harfleri içeren normal adlar geçer.
    expect(
      (await api('POST', `/api/groups/${gid}/players`, { token: owner, body: { name: 'Sikke Ali', score: 60, role: 'her' } }))
        .status,
    ).toBe(200);
  });
});
