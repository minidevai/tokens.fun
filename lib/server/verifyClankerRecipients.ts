/**
 * Lightweight, server-side verification of a Clanker token's on-chain reward
 * recipients. The client-signed create flow builds the reward split in the
 * browser; without this, a modified client could deploy paying 100% to itself
 * and still get listed with an honest-looking split in our DB.
 *
 * This does ONE bounded read — `tokenRewards(token)` on the fee-conversion locker
 * — and confirms the platform + MINI-buyback wallets are on-chain recipients at
 * (at least) their expected bps. It also re-derives the protocol from the pool
 * hook, so `protocol` is never trusted from the request body.
 *
 * Trust vs availability: a SUCCESSFUL read that shows the platform slot missing
 * is rejected (that's a real bypass). An RPC failure fails OPEN (returns
 * `verified:false` without blocking) + should be alerted — the old multi-read
 * verifier was removed for hammering public RPCs and blocking launches.
 */
import { createPublicClient, http, getAddress, type Address } from "viem";
import { base } from "viem/chains";
import { CLANKER_BASE } from "@/lib/launch/clankerFees";

// Expected minimums (of the post-20%-cut pool). Platform is 5000 (no referral) or
// 4500 (referral); MINI is 1000. We require at least these to catch a stripped split.
const MIN_PLATFORM_BPS = 4500;
const MIN_MINI_BPS = 1000;

const KNOWN_CLANKER_HOOKS = new Set(
  [CLANKER_BASE.dynamicHookV2, "0x34a45c6B61876d739400Bd71228CbcbD4F53E8cC"].map((h) =>
    h.toLowerCase(),
  ),
);

const tokenRewardsAbi = [
  {
    type: "function",
    name: "tokenRewards",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "token", type: "address" },
          {
            name: "poolKey",
            type: "tuple",
            components: [
              { name: "currency0", type: "address" },
              { name: "currency1", type: "address" },
              { name: "fee", type: "uint24" },
              { name: "tickSpacing", type: "int24" },
              { name: "hooks", type: "address" },
            ],
          },
          { name: "positionId", type: "uint256" },
          { name: "numPositions", type: "uint256" },
          { name: "rewardBps", type: "uint16[]" },
          { name: "rewardAdmins", type: "address[]" },
          { name: "rewardRecipients", type: "address[]" },
        ],
      },
    ],
  },
] as const;

export type ClankerRecipientCheck =
  | { verified: true; protocol: "clanker"; poolHook: Address }
  | { verified: false; reason: string; rpcError?: boolean };

function client() {
  const rpc =
    process.env.BASE_RPC_URL ||
    (process.env.ALCHEMY_API_KEY
      ? `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : "https://base.publicnode.com");
  return createPublicClient({ chain: base, transport: http(rpc, { timeout: 15_000 }) });
}

export async function verifyClankerRecipients(
  tokenAddress: string,
  platformWallet: string | undefined,
  miniWallet: string | undefined,
): Promise<ClankerRecipientCheck> {
  if (!platformWallet || !miniWallet) {
    // Can't verify without the expected wallets configured — fail open, don't block.
    return { verified: false, reason: "platform/mini wallet not configured", rpcError: true };
  }
  let info: {
    poolKey: { hooks: string };
    rewardBps: readonly number[];
    rewardRecipients: readonly string[];
  };
  try {
    info = (await client().readContract({
      address: CLANKER_BASE.lpLockerFeeConversion,
      abi: tokenRewardsAbi,
      functionName: "tokenRewards",
      args: [getAddress(tokenAddress)],
    })) as typeof info;
  } catch (err) {
    // RPC failure → fail open (do not block the launch), signal for alerting.
    return {
      verified: false,
      reason: `on-chain read failed: ${err instanceof Error ? err.message : String(err)}`,
      rpcError: true,
    };
  }

  const hook = info.poolKey?.hooks?.toLowerCase();
  if (!hook || !KNOWN_CLANKER_HOOKS.has(hook)) {
    return { verified: false, reason: `pool hook ${hook} is not a known Clanker hook` };
  }

  const platform = platformWallet.toLowerCase();
  const mini = miniWallet.toLowerCase();
  const bpsByRecipient = new Map<string, number>();
  for (let i = 0; i < info.rewardRecipients.length; i++) {
    const r = info.rewardRecipients[i]?.toLowerCase();
    if (r) bpsByRecipient.set(r, (bpsByRecipient.get(r) ?? 0) + Number(info.rewardBps[i] ?? 0));
  }

  const platformBps = bpsByRecipient.get(platform) ?? 0;
  const miniBps = bpsByRecipient.get(mini) ?? 0;
  if (platformBps < MIN_PLATFORM_BPS) {
    return {
      verified: false,
      reason: `platform wallet has ${platformBps}bps on-chain (expected >= ${MIN_PLATFORM_BPS})`,
    };
  }
  if (miniBps < MIN_MINI_BPS) {
    return {
      verified: false,
      reason: `MINI buyback wallet has ${miniBps}bps on-chain (expected >= ${MIN_MINI_BPS})`,
    };
  }

  return { verified: true, protocol: "clanker", poolHook: getAddress(hook) };
}
