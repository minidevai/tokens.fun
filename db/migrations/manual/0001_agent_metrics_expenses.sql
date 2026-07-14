-- Spend transparency: where the agent's money went (breakdown by kind + recent spend log).
-- Fed by the agent's metrics snapshot loop (POST /api/v1/agent/metrics → expenses_json).
ALTER TABLE agent_metrics ADD COLUMN IF NOT EXISTS expenses_json jsonb;
