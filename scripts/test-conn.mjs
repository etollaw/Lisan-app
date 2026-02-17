import "dotenv/config";
import pg from "pg";

const { Client } = pg;

const c = new Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 10000,
});
try {
  await c.connect();
  const r = await c.query("SELECT current_database() as db, current_user as usr");
  console.log("✅ Connected!", r.rows[0]);
} catch (e) {
  console.error("❌ FAIL:", e.message);
} finally {
  await c.end();
}
