// Yerel geliştirme için örnek veri. API'nin çalışıyor olması gerekir (pnpm dev).
//   node scripts/seed-demo.js
// Giriş: kullanıcı adı "kaptan", şifre "kadrom123" (yönetici). Üyeler: emre, kaan, mert, can (aynı şifre).
import { createPool } from '../server/db.js';
import { balanceTeams } from '../src/lib/balance.js';
import { arrangeTeam } from '../src/lib/lineup.js';

const API = process.env.API_URL ?? 'http://localhost:8787/api';
const PASSWORD = 'kadrom123';

async function call(method, path, { token, body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${data.error}`);
  return data;
}

async function account(username, displayName) {
  try {
    return (await call('POST', '/auth/register', { body: { username, password: PASSWORD, displayName } })).token;
  } catch {
    return (await call('POST', '/auth/login', { body: { username, password: PASSWORD } })).token;
  }
}

const ROSTER = [
  ['Emre', 88, 'kaleci'],
  ['Kaan', 81, 'kaleci'],
  ['Burak', 64, 'defans'],
  ['Mert', 80, 'defans'],
  ['Serkan', 78, 'defans'],
  ['Hakan', 67, 'defans'],
  ['Tolga', 72, 'defans'],
  ['Onur', 55, 'hucum'],
  ['Can', 68, 'hucum'],
  ['Volkan', 41, 'hucum'],
  ['Barış', 77, 'hucum'],
  ['Uğur', 63, 'hucum'],
  ['Deniz', 91, 'her'],
];

const admin = await account('kaptan', 'Oğuz');
let g = await call('POST', '/groups', { token: admin, body: { name: 'Salı Akşamı', role: 'her', score: 74 } });
const gid = g.id;
for (const [name, score, role] of ROSTER) {
  g = await call('POST', `/groups/${gid}/players`, { token: admin, body: { name, score, role } });
}
const pid = (name) => g.players.find((p) => p.name === name).id;

const inv = await call('POST', `/groups/${gid}/invites`, { token: admin, body: { ttlMinutes: 60 * 24 * 7 } });
const members = {};
for (const [u, name] of [
  ['emre', 'Emre'],
  ['kaan', 'Kaan'],
  ['mert', 'Mert'],
  ['can', 'Can'],
]) {
  members[name] = await account(u, name);
  await call('POST', `/invites/${inv.code}/join`, { token: members[name], body: { playerId: pid(name) } });
}
await call('POST', `/groups/${gid}/invites`, { token: admin, body: { ttlMinutes: 90, maxUses: 5 } });
await call('POST', `/groups/${gid}/rules`, { token: admin, body: { a: pid('Deniz'), b: pid('Barış'), kind: 'apart' } });

const pool = createPool();
const random = (() => {
  let s = 7;
  return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
})();
const names = [
  ['Yıldırım Kartallar', 'mavi', 'Paslı Panterler', 'beyaz'],
  ['Ofsayt Bekçileri', 'sari', 'Çay Ocağı United', 'kirmizi'],
  ['Kara Kurtlar', 'siyah', 'Altın Şahinler', 'turuncu'],
  ['Gece Akıncılar', 'turuncu', 'Uzatmalar', 'beyaz'],
];
const scores = [
  [5, 3],
  [2, 2],
  [4, 6],
  [3, 1],
];

for (let w = 0; w < 4; w += 1) {
  const view = await call('POST', `/groups/${gid}/matches`, {
    token: admin,
    body: { startsAt: Date.now() - (4 - w) * 7 * 86400000, place: 'Yıldız Halı Saha', capacity: 12 },
  });
  const m = view.matches[0];
  const players = view.players.filter((p) => !(w === 1 && p.name === 'Volkan')).slice(0, 12);
  for (const p of players) {
    await call('PUT', `/groups/${gid}/matches/${m.id}/attendance/${p.id}`, { token: admin, body: { going: true } });
  }
  const r = balanceTeams(players, { random });
  const [an, ac, bn, bc] = names[w];
  const teams = [
    { name: an, color: ac, slots: arrangeTeam(r.teamA) },
    { name: bn, color: bc, slots: arrangeTeam(r.teamB) },
  ];
  await call('PUT', `/groups/${gid}/matches/${m.id}/lineup`, {
    token: admin,
    body: { lineup: { teams, meta: { exact: r.exact, scoreDiff: r.scoreDiff, alternatives: r.alternatives, key: r.key } } },
  });
  const [sa, sb] = scores[w];
  const scorers = (team, n) => {
    const ids = [...team.slots.att, ...team.slots.def];
    const out = {};
    for (let i = 0; i < n; i += 1) out[ids[i % ids.length]] = (out[ids[i % ids.length]] ?? 0) + 1;
    return out;
  };
  await call('POST', `/groups/${gid}/matches/${m.id}/result`, {
    token: admin,
    body: { scoreA: sa, scoreB: sb, goals: { ...scorers(teams[0], Math.min(sa, 3)), ...scorers(teams[1], Math.min(sb, 2)) } },
  });
  // Üyeler birbirini puanlar (yalnız oynayanlar, kendine değil).
  const played = new Set([...r.teamA, ...r.teamB].map((p) => p.id));
  for (const [name, token] of Object.entries({ Oğuz: admin, ...members })) {
    const me = name === 'Oğuz' ? view.me.playerId : pid(name);
    if (!played.has(me)) continue;
    const ratings = {};
    for (const p of played) if (p !== me) ratings[p] = 4 + Math.floor(random() * 7);
    await call('PUT', `/groups/${gid}/matches/${m.id}/ratings`, { token, body: { ratings } });
  }
  // Son maç dışındakileri geçmişe taşı (puanlama penceresi kapanmış olsun).
  if (w < 3) {
    await pool.query(
      `UPDATE matches SET played_at = now() - ($2 || ' days')::interval, created_at = now() - ($2 || ' days')::interval WHERE id = $1`,
      [m.id, String((3 - w) * 7)],
    );
  }
}

// Bu haftanın maçı: katılım açık
const open = await call('POST', `/groups/${gid}/matches`, {
  token: admin,
  body: { startsAt: Date.now() + 2 * 86400000, place: 'Yıldız Halı Saha, 2 numara', capacity: 12 },
});
const order = ['Deniz', 'Emre', 'Mert', 'Barış', 'Serkan', 'Kaan', 'Tolga', 'Can', 'Hakan', 'Burak', 'Uğur', 'Onur', 'Volkan'];
for (const name of order) {
  await call('PUT', `/groups/${gid}/matches/${open.matches[0].id}/attendance/${pid(name)}`, { token: admin, body: { going: true } });
}
await call('PUT', `/groups/${gid}/matches/${open.matches[0].id}/attendance/${open.me.playerId}`, {
  token: admin,
  body: { going: false },
});
// İkinci gün: her perşembe 22:00 düzenli maç (grup bir havuz, iki ayrı maç).
await call('POST', `/groups/${gid}/schedules`, {
  token: admin,
  body: { weekday: 4, minute: 22 * 60, place: 'Merkez Saha', capacity: 10 },
});
await pool.end();
console.log(`Hazır. Giriş: kaptan / ${PASSWORD}. Grup: ${gid}`);
