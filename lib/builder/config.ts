/**
 * Builder is the first-party agent (ticker BUILD). The token page is generic
 * (any agent), so Builder-specific UI — the Overview/Market IA, the mission,
 * the "Built by Builder" portfolio, the homepage campaign — must gate on THIS
 * address, never on `variant === "agent"` (which every agent has). Mirrors the
 * hardcoded MINI address in lib/contracts/dopplerContracts.ts.
 */
export const BUILDER_TOKEN_ADDRESS =
  "0x8d884c89b0bb427beee6acad15a8580e2ff63641";

export function isBuilderToken(address?: string | null): boolean {
  return (
    typeof address === "string" &&
    address.toLowerCase() === BUILDER_TOKEN_ADDRESS
  );
}

/** Canonical Builder description for the Builder header (spec-mandated copy). */
export const BUILDER_DESCRIPTION =
  "An autonomous agent that creates and operates onchain products and services.";
