-- TOK-27: agent_metrics read-model table.
-- Applied standalone because `drizzle-kit generate` is currently blocked by
-- unrelated pre-existing schema drift (deployed_tokens.decimals). Apply with:
--   psql "$DATABASE_URL" -f db/migrations/manual/0000_agent_metrics.sql
-- (idempotent — safe to re-run).
CREATE TABLE IF NOT EXISTS "agent_metrics" (
  "treasury_address"   varchar(42) PRIMARY KEY NOT NULL,
  "token_address"      varchar(42),
  "runway_days"        double precision,
  "credit_burn_7d_avg" double precision,
  "credit_balance"     double precision,
  "treasury_usd"       double precision,
  "revenue_usd"        double precision,
  "net_profit_usd"     double precision,
  "dividends_usd"      double precision,
  "holdings_json"      jsonb,
  "status"             varchar(32),
  "updated_at"         timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "agent_metrics_token_idx" ON "agent_metrics" ("token_address");
