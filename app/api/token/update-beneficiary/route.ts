import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq } from "drizzle-orm";
import { createPublicClient, http, getAddress, isAddress, type Hex } from "viem";
import { base } from "viem/chains";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

export const dynamic = "force-dynamic";

/**
 * POST /api/token/update-beneficiary
 *
 * Keeps the DB's `rewardRecipients` in sync after an on-chain `updateBeneficiary(poolId, newRecipient)`.
 * The admin panel reads recipients from the DB, so without this the UI shows the stale deploy-time
 * recipient forever. Called by the client right after the on-chain tx confirms.
 *
 * SECURITY (never trust the client): we do NOT take the client's word that the recipient changed. We
 * re-read `getShares(poolId, newRecipient)` on-chain and only update the DB if the new recipient actually
 * holds the position now (shares > 0). The on-chain `updateBeneficiary` is itself msg.sender-gated to the
 * current beneficiary, so a caller who couldn't change it on-chain can't spoof a DB change here either.
 */

const GET_SHARES_ABI = [
  {
    name: "getShares",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "poolId", type: "bytes32" },
      { name: "beneficiary", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

function rpcUrl(): string {
  if (process.env.BASE_RPC_URL) return process.env.BASE_RPC_URL;
  if (process.env.RPC_URL) return process.env.RPC_URL;
  const key = process.env.ALCHEMY_API_KEY;
  if (key) return `https://base-mainnet.g.alchemy.com/v2/${key}`;
  return "https://mainnet.base.org";
}

export async function POST(request: NextRequest) {
  let body: { tokenAddress?: string; oldRecipient?: string; newRecipient?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { tokenAddress, oldRecipient, newRecipient } = body;
  if (!tokenAddress || !isAddress(tokenAddress)) {
    return NextResponse.json({ error: "Valid tokenAddress is required" }, { status: 400 });
  }
  if (!newRecipient || !isAddress(newRecipient)) {
    return NextResponse.json({ error: "Valid newRecipient is required" }, { status: 400 });
  }
  if (!oldRecipient || !isAddress(oldRecipient)) {
    return NextResponse.json({ error: "Valid oldRecipient is required" }, { status: 400 });
  }

  // AUTHZ: only the beneficiary being replaced may sync this change. On-chain `updateBeneficiary` is
  // msg.sender-gated to the current beneficiary, so the legitimate caller is `oldRecipient` — require a
  // Privy token proving they control that wallet (all linked wallets are SIWE-proven). This stops an
  // unauthenticated caller from rewriting any token's recipients.
  const caller = await verifyPrivyToken(request.headers.get("authorization"));
  if (!caller) {
    return NextResponse.json({ error: "Unauthorized — valid Privy token required" }, { status: 401 });
  }
  if (!caller.linkedWalletAddresses.includes(oldRecipient.toLowerCase())) {
    console.warn(
      `[update-beneficiary] forbidden: caller ${caller.walletAddress ?? "?"} does not control oldRecipient ${oldRecipient.toLowerCase()}`,
    );
    return NextResponse.json({ error: "Caller does not control oldRecipient" }, { status: 403 });
  }

  // Load the token + its poolId/poolHook + current recipients.
  const rows = await db
    .select({
      poolId: deployedTokens.poolId,
      poolHook: deployedTokens.poolHook,
      rewardRecipients: deployedTokens.rewardRecipients,
    })
    .from(deployedTokens)
    .where(eq(deployedTokens.tokenAddress, tokenAddress.toLowerCase()))
    .limit(1);

  const token = rows[0];
  if (!token) {
    return NextResponse.json({ error: "Token not found" }, { status: 404 });
  }
  if (!token.poolId || !token.poolHook) {
    return NextResponse.json({ error: "Token has no poolId/poolHook — not a Doppler pool" }, { status: 400 });
  }

  // Server-side verification: the new recipient must actually hold the position on-chain now.
  const client = createPublicClient({ chain: base, transport: http(rpcUrl()) });
  const readShares = (who: string) =>
    client.readContract({
      address: getAddress(token.poolHook!),
      abi: GET_SHARES_ABI,
      functionName: "getShares",
      args: [token.poolId as Hex, getAddress(who)],
    }) as Promise<bigint>;

  let newShares: bigint;
  let oldShares: bigint;
  try {
    [newShares, oldShares] = await Promise.all([readShares(newRecipient), readShares(oldRecipient)]);
  } catch (e) {
    return NextResponse.json(
      { error: `On-chain verification failed: ${e instanceof Error ? e.message : String(e)}` },
      { status: 502 },
    );
  }

  // The old recipient must have actually given up the slot (0 shares) — proves the move happened on-chain,
  // not just that the new address holds some other position.
  if (oldShares > BigInt(0)) {
    return NextResponse.json(
      { error: "oldRecipient still holds shares on-chain — update not confirmed. Refusing to sync DB." },
      { status: 409 },
    );
  }

  if (newShares <= BigInt(0)) {
    console.warn(
      `[update-beneficiary] refused: token=${tokenAddress.toLowerCase()} newRecipient=${newRecipient.toLowerCase()} has 0 shares on-chain (update not confirmed)`,
    );
    return NextResponse.json(
      { error: "New recipient holds no shares on-chain yet — update not confirmed. Refusing to sync DB." },
      { status: 409 },
    );
  }

  // Swap the recipient in the stored manifest (keep the slot's bps; admin follows the recipient in Doppler).
  const current = Array.isArray(token.rewardRecipients)
    ? (token.rewardRecipients as { recipient: string; admin: string; bps: number }[])
    : [];
  const oldLc = oldRecipient.toLowerCase();
  const newLc = newRecipient.toLowerCase();
  let matched = false;
  const updated = current.map((r) => {
    if (r.recipient?.toLowerCase() === oldLc) {
      matched = true;
      return { ...r, recipient: newLc, admin: newLc };
    }
    return r;
  });
  if (!matched) {
    return NextResponse.json(
      { error: "oldRecipient not found among the token's reward recipients" },
      { status: 404 },
    );
  }

  await db
    .update(deployedTokens)
    .set({ rewardRecipients: updated })
    .where(eq(deployedTokens.tokenAddress, tokenAddress.toLowerCase()));

  console.log(
    `[update-beneficiary] synced token=${tokenAddress.toLowerCase()} ${oldLc} -> ${newLc} (verified ${newShares.toString()} shares on-chain)`,
  );
  return NextResponse.json({ success: true, rewardRecipients: updated });
}
