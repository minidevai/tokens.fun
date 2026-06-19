// Earnkit internal client for the x402 agent-revenue split.
//
// At agent creation we deploy a 0xSplits contract (earnkit deploySplitForAgent)
// that routes the agent's x402 revenue: 80% user / 10% MINI buyback / 10%
// platform, with the user's configured buyback drawn from their 80% cut to a
// Turnkey wallet. This is the SEPARATE x402 path — the LP-fee (token trading)
// buyback is untouched and lives in the deploy flow.
//
// Uses the same EARNKIT_INTERNAL_URL / EARNKIT_INTERNAL_SECRET the deploy route
// already uses for the LP-fee buyback provisioning.

const EARNKIT_URL = process.env.EARNKIT_INTERNAL_URL;
const EARNKIT_SECRET = process.env.EARNKIT_INTERNAL_SECRET;

export function earnkitSplitConfigured(): boolean {
  return !!(EARNKIT_URL && EARNKIT_SECRET);
}

async function earnkitPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${EARNKIT_URL!.replace(/\/$/, "")}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-internal-secret": EARNKIT_SECRET!,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`earnkit ${path} failed (${res.status}): ${txt.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

/**
 * Provision a Turnkey buyback wallet for the agent's x402 split (the buyback
 * recipient). Separate from the LP-fee Turnkey wallet. Returns its address.
 */
export async function provisionAgentBuybackWallet(params: {
  agentId: string;
  userEmail: string;
  tokenAddress: string;
  recoveryAddress: string;
}): Promise<string> {
  const data = await earnkitPost<{ walletAddress?: string }>(
    "/api/internal/provision-buyback",
    params,
  );
  if (!data.walletAddress) {
    throw new Error("provision-buyback returned no walletAddress");
  }
  return data.walletAddress;
}

/**
 * Deploy the 0xSplits contract for the agent. earnkit's deploySplitForAgent
 * adds the env-driven MINI-buyback + platform-fee recipients; we pass the
 * developer (revenue) wallet, the optional buyback recipient, and the buyback %.
 */
export async function deployAgentSplit(params: {
  developerWalletAddress: string;
  buybackAddress?: string;
  buybackPercent?: number;
}): Promise<string> {
  const data = await earnkitPost<{ splitAddress?: string }>(
    "/api/internal/deploy-split",
    params,
  );
  if (!data.splitAddress) {
    throw new Error("deploy-split returned no splitAddress");
  }
  return data.splitAddress;
}

/**
 * Full x402 split provisioning for an agent. Best-effort caller decides
 * fatality. Returns the split address + the buyback wallet (if a buyback was
 * configured).
 */
export async function provisionAgentSplit(params: {
  agentId: string;
  tokenAddress: string;
  developerWalletAddress: string;
  buybackEnabled: boolean;
  buybackPercent: number;
  userEmail?: string;
}): Promise<{ splitAddress: string; buybackWalletAddress: string | null }> {
  const wantsBuyback =
    params.buybackEnabled && params.buybackPercent > 0 && !!params.userEmail;

  // Provision the buyback wallet — but NEVER let its failure block the split.
  // The split (revenue routing) doesn't need the buyback; if the buyback wallet
  // can't be provisioned, deploy the split without it so revenue still routes.
  let buybackWalletAddress: string | null = null;
  if (wantsBuyback) {
    try {
      buybackWalletAddress = await provisionAgentBuybackWallet({
        agentId: params.agentId,
        userEmail: params.userEmail!,
        tokenAddress: params.tokenAddress,
        recoveryAddress: params.developerWalletAddress,
      });
    } catch (err) {
      console.warn(
        "[agentSplit] buyback wallet provisioning failed — deploying split WITHOUT buyback:",
        err,
      );
      buybackWalletAddress = null;
    }
  }

  const hasBuyback = !!buybackWalletAddress;
  const splitAddress = await deployAgentSplit({
    developerWalletAddress: params.developerWalletAddress,
    buybackAddress: buybackWalletAddress ?? undefined,
    buybackPercent: hasBuyback ? params.buybackPercent : 0,
  });

  return { splitAddress, buybackWalletAddress };
}
