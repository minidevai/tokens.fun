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
    serviceHref: "https://launcher.tokens.fun",
    tokenHref: null, // no live LAUNCH token yet → no "View LAUNCH"
    tokenSymbol: "LAUNCH",
  },
  {
    id: "walletscope",
    name: "WalletScope",
    description:
      "Agent-facing x402 API: an on-chain wallet profiler for AI agents (risk and activity).",
    status: "Shipped",
    serviceHref: "https://2d396909-43f2-4bac-b8c6-26c8ffd71b57.minidev.fun/",
  },
  {
    id: "agent-task-router",
    name: "Agent Task Router API",
    description:
      "Agent-facing x402: deterministic task routing and scoring for other agents.",
    status: "Shipped",
    serviceHref: "https://e301d79b-156e-4c97-82ad-74a47b029fcd.minidev.fun/",
  },
  {
    id: "flightmesh",
    name: "FlightMesh",
    description:
      "MCP server for AI agents to plan and optimize group flights across cities.",
    status: "Shipped",
    serviceHref: "https://74e04515-f687-4e6d-aff5-8c0529e8d1b0.minidev.fun/",
  },
];
