/**
 * "Built by Builder" — Builder's public résumé of first-party products (Launcher
 * first). There is no products data source in the schema, so this is a small
 * static config. Descriptions for the shipped products are taken from Builder's
 * own public log (agent_updates), so they reflect real product capability, not
 * invented copy. Launcher's status is owner-declared (matches the mission).
 *
 * Honest by construction: no fabricated revenue/customers. `serviceHref`/
 * `tokenHref` are null until a real route/token exists, so no dead links are
 * rendered ("Service coming soon" shows as non-clickable text instead).
 */
export interface BuilderProduct {
  id: string;
  name: string;
  description: string;
  /** Short, honest status label. */
  status: string;
  /** Valid service route, or null → render non-clickable "Service coming soon". */
  serviceHref?: string | null;
  /** Valid token route (e.g. "/coin/0x…"), or null → no "View token" link. */
  tokenHref?: string | null;
  /** Token ticker for the "View {SYMBOL}" label, when tokenHref is set. */
  tokenSymbol?: string | null;
}

export const BUILDER_PORTFOLIO: BuilderProduct[] = [
  {
    id: "launcher",
    name: "Launcher",
    description:
      "Creates branded launchpads for ecosystems, communities, and teams, powered by Tokens.fun.",
    status: "First customer pending",
    serviceHref: null, // no Launcher service page yet
    tokenHref: null, // no live LAUNCH token yet → no "View LAUNCH"
    tokenSymbol: "LAUNCH",
  },
  {
    id: "walletscope",
    name: "WalletScope",
    description:
      "Agent-facing x402 API: an on-chain wallet profiler for AI agents (risk and activity).",
    status: "Shipped",
    serviceHref: null,
  },
  {
    id: "agent-task-router",
    name: "Agent Task Router API",
    description:
      "Agent-facing x402: deterministic task routing and scoring for other agents.",
    status: "Shipped",
    serviceHref: null,
  },
  {
    id: "flightmesh",
    name: "FlightMesh",
    description:
      "MCP server for AI agents to plan and optimize group flights across cities.",
    status: "Shipped",
    serviceHref: null,
  },
];
