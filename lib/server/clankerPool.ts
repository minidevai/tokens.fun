/**
 * A Clanker coin's Uniswap V4 pool id, read from the locker. The coin page's chart and the Uniswap link key off it.
 */
import { createPublicClient, http, getAddress, encodeAbiParameters, keccak256 } from "viem";
import { getChain } from "@/lib/chains/registry";

/** A Uniswap V4 PoolKey (as returned by the Clanker locker's tokenRewards). */
export interface V4PoolKey {
  currency0: string;
  currency1: string;
  fee: number | bigint;
  tickSpacing: number | bigint;
  hooks: string;
}

/**
 * The Uniswap V4 pool id = keccak256(abi.encode(PoolKey)). This is the identifier
 * GeckoTerminal (and every V4 indexer) uses to key a pool — we store it as the
 * token's `poolId` so the chart embed resolves. Verified to reproduce MINI's
 * on-chain pool id exactly.
 */
export function computeV4PoolId(k: V4PoolKey): `0x${string}` {
  return keccak256(
    encodeAbiParameters(
      [
        { type: "address" },
        { type: "address" },
        { type: "uint24" },
        { type: "int24" },
        { type: "address" },
      ],
      [
        getAddress(k.currency0),
        getAddress(k.currency1),
        Number(k.fee),
        Number(k.tickSpacing),
        getAddress(k.hooks),
      ],
    ),
  );
}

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

function client(chainId: number) {
  const c = getChain(chainId);
  return createPublicClient({ chain: c.viemChain, transport: http(c.rpcUrl, { timeout: 15_000 }) });
}

/**
 * Read a Clanker token's V4 pool id straight from the on-chain locker. Used by /api/v1/deploy. Returns null if the token isn't a Clanker
 * token or the read fails (chart just stays unavailable — never blocks the deploy).
 */
export async function readClankerPoolId(
  tokenAddress: string,
  chainId: number = 8453,
  // Retry through RPC propagation lag when reading right after a deploy (opt-in).
  opts: { retries?: number; retryDelayMs?: number } = {},
): Promise<`0x${string}` | null> {
  const retries = Math.max(0, opts.retries ?? 0);
  const retryDelayMs = opts.retryDelayMs ?? 1500;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const info = (await client(chainId).readContract({
        address: getChain(chainId).clankerLocker,
        abi: tokenRewardsAbi,
        functionName: "tokenRewards",
        args: [getAddress(tokenAddress)],
      })) as { poolKey: V4PoolKey };
      const hook = info.poolKey?.hooks?.toLowerCase();
      if (!hook || hook === "0x0000000000000000000000000000000000000000") {
        // Registered but no hook yet, or genuinely not Clanker — retry once more in
        // case it's propagation lag, otherwise give up (chart stays unavailable).
        if (attempt < retries) { await new Promise((r) => setTimeout(r, retryDelayMs)); continue; }
        return null;
      }
      return computeV4PoolId(info.poolKey);
    } catch {
      if (attempt < retries) { await new Promise((r) => setTimeout(r, retryDelayMs)); continue; }
      return null;
    }
  }
  return null;
}
