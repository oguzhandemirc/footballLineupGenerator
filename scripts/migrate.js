// Veritabanı şemasını günceller: DATABASE_URL (varsayılan postgres://localhost/kadrom)
import { createPool, migrate } from '../server/db.js';

const pool = createPool();
await migrate(pool);
await pool.end();
console.log('Şema güncel.');
