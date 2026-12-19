// npm run db:migrate   apply pending migrations
// npm run db:status    show the driver, applied migrations and row counts
import { closeDb, driverName, getDb, query } from '../lib/admin/db.js';

for (const file of ['.env.local', '.env']) {
  try { process.loadEnvFile(file); } catch { /* optional */ }
}

try {
  const db = await getDb(); // opening the database applies anything pending
  console.log(`Database: ${driverName() === 'pglite' ? 'embedded Postgres (.data/pglite)' : 'Postgres from the environment'}`);
  console.log(db.applied.length ? `Applied now: ${db.applied.join(', ')}` : 'No pending migrations.');
  if (process.argv[2] === 'status') {
    const tables = await query("select table_name as name from information_schema.tables where table_schema = 'public' and table_name like 'arveno\\_%' order by 1");
    const rows = [];
    for (const { name } of tables) rows.push({ table: name, rows: (await query(`select count(*)::int as n from "${name}"`))[0].n });
    console.table(rows);
  }
} catch (error) {
  console.error(`Database error: ${error.message}`);
  process.exitCode = 1;
} finally {
  await closeDb().catch(() => {});
}
