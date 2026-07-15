-- The agent's grounded investor updates (design §4). Narrative-only; numbers live in agent_metrics.
CREATE TABLE IF NOT EXISTS agent_updates (
  id text PRIMARY KEY, -- uuid string, generated server-side (matches the rest of the schema)
  token_address varchar(42) NOT NULL,
  audience varchar(16) NOT NULL DEFAULT 'traders',
  kind varchar(24) NOT NULL DEFAULT 'update',
  body text NOT NULL,
  ref_tx_hash varchar(66),
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agent_updates_token_idx ON agent_updates (token_address, created_at);
