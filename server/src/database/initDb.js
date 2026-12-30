import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "../config/db.js";

const dirname = path.dirname(fileURLToPath(import.meta.url));

async function initDb() {
  try {
    const schemaPath = path.join(dirname, "schema.sql");
    const sql = fs.readFileSync(schemaPath, "utf8");
    await pool.query(sql);
    const res = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"
    );
    console.log(`Schema initialized. ${res.rows.length} tables ready:`);
    console.log(res.rows.map((r) => r.table_name).join(", "));
  } catch (err) {
    console.error("Schema init failed:", err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

initDb();
