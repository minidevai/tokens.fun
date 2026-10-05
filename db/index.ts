import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import * as analytics from "./analytics";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is not set");
}

// Standard Postgres (Railway). A small pool: the site, crons and scripts each hold their own.
// prepare: false keeps it compatible with transaction-pooling proxies.
const client = postgres(process.env.DATABASE_URL, { max: 5, idle_timeout: 20, connect_timeout: 10, prepare: false });
export const db = drizzle(client, { schema: { ...schema, ...analytics } });
