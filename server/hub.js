// Grup değişikliklerini açık sekmelere iletir (Server-Sent Events).
// Postgres LISTEN/NOTIFY kullanıldığı için birden çok sunucu kopyası da birbirinin
// değişikliğini duyar.

const CHANNEL = 'kadrom_group_changed';

export function createHub(pool) {
  const listeners = new Map(); // groupId -> Set<(version) => void>
  let listenClient = null;

  function deliver(groupId, version) {
    for (const fn of listeners.get(groupId) ?? []) fn(version);
  }

  async function start() {
    listenClient = await pool.connect();
    listenClient.on('notification', (msg) => {
      const [groupId, version] = String(msg.payload).split(':');
      deliver(groupId, Number(version));
    });
    await listenClient.query(`LISTEN ${CHANNEL}`);
  }

  async function stop() {
    if (!listenClient) return;
    await listenClient.query(`UNLISTEN ${CHANNEL}`).catch(() => {});
    listenClient.release();
    listenClient = null;
  }

  /** İşlem içinde çağrılır; NOTIFY yalnız işlem başarıyla biterse gönderilir. */
  async function bump(client, groupId) {
    const { rows } = await client.query(
      'UPDATE groups SET version = version + 1 WHERE id = $1 RETURNING version',
      [groupId],
    );
    const version = rows[0]?.version;
    await client.query('SELECT pg_notify($1, $2)', [CHANNEL, `${groupId}:${version}`]);
    return version;
  }

  function subscribe(groupId, fn) {
    if (!listeners.has(groupId)) listeners.set(groupId, new Set());
    listeners.get(groupId).add(fn);
    return () => {
      const set = listeners.get(groupId);
      set?.delete(fn);
      if (set && !set.size) listeners.delete(groupId);
    };
  }

  return { start, stop, bump, subscribe };
}
