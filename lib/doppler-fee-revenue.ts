import { createPublicClient, http, parseAbiItem, type Hex } from "viem";
import { base } from "viem/chains";
import { eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { DOPPLER_CONTRACTS } from "@/lib/contracts/dopplerContracts";

const WETH_ADDRESS = DOPPLER_CONTRACTS.WETH.toLowerCase();
const COLLECT_EVENT_BATCH_SIZE = BigInt(500_000);
export const DOPPLER_COLLECT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const DOPPLER_COLLECT_EVENT_CONTRACTS = [
  DOPPLER_CONTRACTS.DopplerHookInitializer,
  DOPPLER_CONTRACTS.MulticurveInitializer,
  DOPPLER_CONTRACTS.ScheduledMulticurveInitializer,
  DOPPLER_CONTRACTS.DecayMulticurveInitializer,
  DOPPLER_CONTRACTS.StreamableFeesLocker,
  DOPPLER_CONTRACTS.StreamableFeesLockerV2,
] as const;

const COLLECT_EVENT_ABI = parseAbiItem(
  "event Collect(bytes32 indexed poolId, uint256 fees0, uint256 fees1)"
);

export const COLLECT_FEES_ABI = [
  {
    name: "collectFees",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "poolId", type: "bytes32" }],
    outputs: [
      { name: "fees0", type: "uint128" },
      { name: "fees1", type: "uint128" },
    ],
  },
] as const;

export const REHYPE_HOOK_FEES_ABI = [
  {
    name: "getHookFees",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "poolId", type: "bytes32" }],
    outputs: [
      { name: "fees0", type: "uint128" },
      { name: "fees1", type: "uint128" },
      { name: "beneficiaryFees0", type: "uint128" },
      { name: "beneficiaryFees1", type: "uint128" },
      { name: "airlockOwnerFees0", type: "uint128" },
      { name: "airlockOwnerFees1", type: "uint128" },
      { name: "customFee", type: "uint24" },
    ],
  },
] as const;

export type DopplerCollectedFees = {
  collectedFees0Raw: string;
  collectedFees1Raw: string;
  collectCount: number;
  lastCollectAt: Date | null;
};

export type TokenSideFees = {
  tokenFeesRaw: string;
  wethFeesRaw: string;
  tokenIsCurrency0: boolean;
};

export type DopplerGrossPendingFees = {
  fees0Raw: string;
  fees1Raw: string;
  beneficiaryFees0Raw: string;
  beneficiaryFees1Raw: string;
  airlockOwnerFees0Raw: string;
  airlockOwnerFees1Raw: string;
  contractAddress: string | null;
};

export function resolveGrossPendingFees({
  fees0,
  fees1,
  beneficiaryFees0,
  beneficiaryFees1,
  airlockOwnerFees0,
  airlockOwnerFees1,
}: {
  fees0: bigint;
  fees1: bigint;
  beneficiaryFees0: bigint;
  beneficiaryFees1: bigint;
  airlockOwnerFees0: bigint;
  airlockOwnerFees1: bigint;
}) {
  return {
    grossFees0: fees0 > beneficiaryFees0 + airlockOwnerFees0
      ? fees0
      : beneficiaryFees0 + airlockOwnerFees0,
    grossFees1: fees1 > beneficiaryFees1 + airlockOwnerFees1
      ? fees1
      : beneficiaryFees1 + airlockOwnerFees1,
  };
}

type FeeContractLookup = {
  poolId?: string | null;
  locker?: string | null;
  poolHook?: string | null;
  tokenAdmin?: string | null;
};

function getRpcUrl() {
  return (
    process.env.BASE_RPC_URL ||
    (process.env.ALCHEMY_API_KEY
      ? `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : null) ||
    "https://base.publicnode.com"
  );
}

function normalizeHex(value: unknown, length: number) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  if (!new RegExp(`^0x[0-9a-f]{${length}}$`).test(trimmed)) return null;
  return trimmed;
}

export function mapPoolFeesToTokenSides({
  tokenAddress,
  pairedToken,
  fees0Raw,
  fees1Raw,
}: {
  tokenAddress: string;
  pairedToken?: string | null;
  fees0Raw: string;
  fees1Raw: string;
}): TokenSideFees {
  const token = tokenAddress.toLowerCase();
  const pair = (pairedToken || WETH_ADDRESS).toLowerCase();
  const tokenIsCurrency0 = token < pair;

  return {
    tokenFeesRaw: tokenIsCurrency0 ? fees0Raw : fees1Raw,
    wethFeesRaw: tokenIsCurrency0 ? fees1Raw : fees0Raw,
    tokenIsCurrency0,
  };
}

export function getCollectFeesContractCandidates({
  locker,
  poolHook,
}: {
  locker?: string | null;
  poolHook?: string | null;
}) {
  const candidates = [
    locker,
    poolHook,
    DOPPLER_CONTRACTS.DopplerHookInitializer,
    DOPPLER_CONTRACTS.MulticurveInitializer,
    DOPPLER_CONTRACTS.ScheduledMulticurveInitializer,
    DOPPLER_CONTRACTS.DecayMulticurveInitializer,
    DOPPLER_CONTRACTS.StreamableFeesLocker,
    DOPPLER_CONTRACTS.StreamableFeesLockerV2,
  ];

  return Array.from(
    new Map(
      candidates
        .filter((value): value is string => !!value)
        .map((value) => [value.toLowerCase(), value as `0x${string}`])
    ).values()
  );
}

export function getCollectEventContractCandidates() {
  return Array.from(
    new Map(
      DOPPLER_COLLECT_EVENT_CONTRACTS.map((value) => [
        value?.toLowerCase(),
        value as `0x${string}`,
      ])
        .filter((entry): entry is [string, `0x${string}`] => Boolean(entry[0]))
    ).values()
  );
}

export async function getCollectedPoolFees({
  poolId,
  fromBlock,
}: {
  poolId?: string | null;
  fromBlock?: bigint | null;
}): Promise<DopplerCollectedFees> {
  const normalizedPoolId = normalizeHex(poolId, 64);
  if (!normalizedPoolId) {
    return {
      collectedFees0Raw: "0",
      collectedFees1Raw: "0",
      collectCount: 0,
      lastCollectAt: null,
    };
  }

  const publicClient = createPublicClient({
    chain: base,
    transport: http(getRpcUrl(), { timeout: 20_000 }),
  });

  const latestBlock = await publicClient.getBlockNumber();
  const startBlock = fromBlock && fromBlock > BigInt(0) ? fromBlock : BigInt(0);
  let fees0Total = BigInt(0);
  let fees1Total = BigInt(0);
  let collectCount = 0;
  let lastCollectAt: Date | null = null;
  const blockTimestampCache = new Map<bigint, bigint>();

  for (
    let batchStart = startBlock;
    batchStart <= latestBlock;
    batchStart += COLLECT_EVENT_BATCH_SIZE + BigInt(1)
  ) {
    const batchEnd =
      batchStart + COLLECT_EVENT_BATCH_SIZE > latestBlock
        ? latestBlock
        : batchStart + COLLECT_EVENT_BATCH_SIZE;

    const logs = await publicClient.getLogs({
      address: getCollectEventContractCandidates(),
      event: COLLECT_EVENT_ABI,
      args: { poolId: normalizedPoolId as Hex },
      fromBlock: batchStart,
      toBlock: batchEnd,
      strict: false,
    });

    for (const log of logs) {
      const fees0 = log.args.fees0;
      const fees1 = log.args.fees1;
      if (typeof fees0 !== "bigint" || typeof fees1 !== "bigint") continue;

      fees0Total += fees0;
      fees1Total += fees1;
      collectCount++;

      let blockTimestamp: bigint | null = null;
      if (log.blockNumber) {
        if (!blockTimestampCache.has(log.blockNumber)) {
          const block = await publicClient.getBlock({ blockNumber: log.blockNumber });
          blockTimestampCache.set(log.blockNumber, block.timestamp);
        }
        blockTimestamp = blockTimestampCache.get(log.blockNumber) ?? null;
      }

      if (blockTimestamp) {
        const collectedAt = new Date(Number(blockTimestamp) * 1000);
        if (!lastCollectAt || collectedAt > lastCollectAt) {
          lastCollectAt = collectedAt;
        }
      }
    }
  }

  return {
    collectedFees0Raw: fees0Total.toString(),
    collectedFees1Raw: fees1Total.toString(),
    collectCount,
    lastCollectAt,
  };
}

export async function simulatePendingPoolFees({
  poolId,
  locker,
  poolHook,
  tokenAdmin,
}: FeeContractLookup) {
  if (!poolId) {
    return {
      fees0Raw: "0",
      fees1Raw: "0",
      contractAddress: null,
    };
  }

  const publicClient = createPublicClient({
    chain: base,
    transport: http(getRpcUrl(), { timeout: 20_000 }),
  });

  const account =
    (normalizeHex(tokenAdmin, 40) as `0x${string}` | null) ||
    (DOPPLER_CONTRACTS.Airlock as `0x${string}`);

  for (const contractAddress of getCollectFeesContractCandidates({ locker, poolHook })) {
    try {
      const { result } = await publicClient.simulateContract({
        address: contractAddress,
        abi: COLLECT_FEES_ABI,
        functionName: "collectFees",
        args: [poolId as Hex],
        account,
      });

      const [fees0, fees1] = result as [bigint, bigint];
      return {
        fees0Raw: fees0.toString(),
        fees1Raw: fees1.toString(),
        contractAddress,
      };
    } catch {
      continue;
    }
  }

  return {
    fees0Raw: "0",
    fees1Raw: "0",
    contractAddress: null,
  };
}

export async function getGrossPendingPoolFees({
  poolId,
  feeType,
}: {
  poolId?: string | null;
  feeType?: string | null;
}): Promise<DopplerGrossPendingFees> {
  if (!poolId || feeType !== "rehype") {
    return {
      fees0Raw: "0",
      fees1Raw: "0",
      beneficiaryFees0Raw: "0",
      beneficiaryFees1Raw: "0",
      airlockOwnerFees0Raw: "0",
      airlockOwnerFees1Raw: "0",
      contractAddress: null,
    };
  }

  const publicClient = createPublicClient({
    chain: base,
    transport: http(getRpcUrl(), { timeout: 20_000 }),
  });

  try {
    const result = await publicClient.readContract({
      address: DOPPLER_CONTRACTS.RehypeDopplerHookInitializer as `0x${string}`,
      abi: REHYPE_HOOK_FEES_ABI,
      functionName: "getHookFees",
      args: [poolId as Hex],
    });

    const [
      fees0,
      fees1,
      beneficiaryFees0,
      beneficiaryFees1,
      airlockOwnerFees0,
      airlockOwnerFees1,
    ] = result;

    const { grossFees0, grossFees1 } = resolveGrossPendingFees({
      fees0,
      fees1,
      beneficiaryFees0,
      beneficiaryFees1,
      airlockOwnerFees0,
      airlockOwnerFees1,
    });

    return {
      fees0Raw: grossFees0.toString(),
      fees1Raw: grossFees1.toString(),
      beneficiaryFees0Raw: beneficiaryFees0.toString(),
      beneficiaryFees1Raw: beneficiaryFees1.toString(),
      airlockOwnerFees0Raw: airlockOwnerFees0.toString(),
      airlockOwnerFees1Raw: airlockOwnerFees1.toString(),
      contractAddress: DOPPLER_CONTRACTS.RehypeDopplerHookInitializer,
    };
  } catch {
    return {
      fees0Raw: "0",
      fees1Raw: "0",
      beneficiaryFees0Raw: "0",
      beneficiaryFees1Raw: "0",
      airlockOwnerFees0Raw: "0",
      airlockOwnerFees1Raw: "0",
      contractAddress: null,
    };
  }
}

async function getEthPriceUsdForRefresh(): Promise<number> {
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd",
      { next: { revalidate: 300 } },
    );
    if (!res.ok) return 0;
    const data = await res.json();
    return Number(data?.ethereum?.usd) || 0;
  } catch {
    return 0;
  }
}

export async function refreshDopplerFeeRevenue() {
  const tokens = await db
    .select({
      id: deployedTokens.id,
      tokenAddress: deployedTokens.tokenAddress,
      pairedToken: deployedTokens.pairedToken,
      poolId: deployedTokens.poolId,
      blockNumber: deployedTokens.blockNumber,
      cachedPriceUsd: deployedTokens.cachedPriceUsd,
    })
    .from(deployedTokens)
    .where(isNotNull(deployedTokens.poolId));

  const ethPriceUsd = await getEthPriceUsdForRefresh();
  const fetchedAt = new Date();
  let updated = 0;
  let zeroed = 0;

  for (const token of tokens) {
    const collected = await getCollectedPoolFees({
      poolId: token.poolId,
      fromBlock: token.blockNumber ?? null,
    });

    const fees = mapPoolFeesToTokenSides({
      tokenAddress: token.tokenAddress,
      pairedToken: token.pairedToken,
      fees0Raw: collected.collectedFees0Raw,
      fees1Raw: collected.collectedFees1Raw,
    });

    const tokenPriceUsd = Number(token.cachedPriceUsd || "0");
    const tokenFees = Number(BigInt(fees.tokenFeesRaw)) / 1e18;
    const wethFees = Number(BigInt(fees.wethFeesRaw)) / 1e18;
    const revenueUsd = tokenFees * tokenPriceUsd + wethFees * ethPriceUsd;

    await db
      .update(deployedTokens)
      .set({
        dopplerCollectedFees0Raw: collected.collectedFees0Raw,
        dopplerCollectedFees1Raw: collected.collectedFees1Raw,
        dopplerCollectedRevenueUsd: revenueUsd > 0 ? revenueUsd.toString() : null,
        dopplerCollectCount: collected.collectCount,
        dopplerLastCollectedAt: collected.lastCollectAt,
        dopplerFeeLastFetchedAt: fetchedAt,
      })
      .where(eq(deployedTokens.id, token.id));

    if (collected.collectCount > 0) updated++;
    else zeroed++;
  }

  return {
    updated,
    zeroed,
    totalTokens: tokens.length,
    source: "chain-logs",
  };
}

export async function refreshSingleDopplerFeeRevenue({
  id,
  poolId,
  blockNumber,
}: {
  id: string;
  poolId?: string | null;
  blockNumber?: bigint | null;
}) {
  const fetchedAt = new Date();
  const collected = await getCollectedPoolFees({
    poolId,
    fromBlock: blockNumber ?? null,
  });

  await db
    .update(deployedTokens)
    .set({
      dopplerCollectedFees0Raw: collected.collectedFees0Raw,
      dopplerCollectedFees1Raw: collected.collectedFees1Raw,
      dopplerCollectedRevenueUsd: null,
      dopplerCollectCount: collected.collectCount,
      dopplerLastCollectedAt: collected.lastCollectAt,
      dopplerFeeLastFetchedAt: fetchedAt,
    })
    .where(eq(deployedTokens.id, id));

  return {
    ...collected,
    fetchedAt,
  };
}
