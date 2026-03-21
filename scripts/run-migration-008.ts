import { neon } from "@neondatabase/serverless";
import * as dotenv from "dotenv";
import { resolve } from "path";

dotenv.config({ path: resolve(process.cwd(), ".env") });

const sql = neon(process.env.DATABASE_URL!);

async function main() {
  console.log("Running migration: add minidev_idea_id column...");
  await sql`ALTER TABLE deployed_tokens ADD COLUMN IF NOT EXISTS minidev_idea_id TEXT`;
  console.log("Done.");
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
